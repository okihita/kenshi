// Server-side OCR bridge to Command Code's OpenAI-compatible vision model.
// The browser turns images / scanned PDF pages into JPEG data URLs; this route
// sends them to the configured multimodal model and returns plain text only.
// The API key stays in .env.local (server only, never NEXT_PUBLIC_*).

import { checkRateLimit, clientIp } from "@/lib/rate-limit";

const DEFAULT_BASE_URL = "https://api.commandcode.ai/provider/v1";
const DEFAULT_MODEL = "deepseek/deepseek-v4-flash";
const MAX_IMAGES = 5;
const MAX_BODY_CHARS = 8_000_000;
const RATE_LIMIT_PER_MIN = 6;
const RATE_WINDOW_MS = 60_000;

const OCR_SYSTEM = `Kamu adalah mesin OCR untuk dokumen pembukuan UMKM Indonesia (mutasi bank, tagihan vendor, faktur penjualan, struk/nota).

Tugas: baca SEMUA teks yang terlihat pada gambar dan tulis ulang apa adanya. Jangan menganalisis, jangan menjelaskan, jangan mengarang angka atau nama yang tidak terbaca.

Aturan keluaran:
1. Balas HANYA teks dokumen, tanpa markdown fence, tanpa komentar pembuka/penutup.
2. Jika dokumen berupa tabel (mis. mutasi bank), tulis baris header lebih dulu lalu setiap baris data pada baris terpisah dengan sel dipisah titik koma (";"). Pertahankan urutan kolom. Contoh: "Tanggal;Keterangan;Mutasi" lalu "05 Des 2026;SETTLEMENT GOFOOD;-9.900.000".
3. Jika dokumen berupa tagihan/faktur/struk, tulis setiap kolom pada baris sendiri dengan format "Label: nilai" memakai label yang tercetak (Tanggal, Invoice, Vendor, Customer, Deskripsi, Total, PPN). Contoh: "Tanggal: 05 Des 2026".
4. Pertahankan angka, tanda minus, titik/koma ribuan, dan tanggal seperti yang tercetak. Jangan membulatkan atau mengonversi angka.
5. Jika ada cap/stempel atau coretan yang menutupi angka, jangan menebak; lewati bagian yang tidak terbaca.
6. Bila beberapa gambar adalah halaman berurutan, tulis teks tiap halaman secara berurutan.`;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function stripFence(text: string): string {
  let s = text.trim();
  if (s.startsWith("```")) {
    const nl = s.indexOf("\n");
    if (nl >= 0) s = s.slice(nl + 1);
    s = s.replace(/```\s*$/, "").trim();
  }
  return s;
}

function isImageDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^data:image\/(?:png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(value) &&
    value.length <= 4_500_000
  );
}

export async function POST(request: Request): Promise<Response> {
  const rl = checkRateLimit(`ocr:${clientIp(request)}`, RATE_LIMIT_PER_MIN, RATE_WINDOW_MS);
  if (!rl.allowed) {
    return new Response(JSON.stringify({ error: "rate_limited", retry_after_sec: rl.retryAfterSec }), {
      status: 429,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Retry-After": String(rl.retryAfterSec),
      },
    });
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  if (rawText.length > MAX_BODY_CHARS) return json({ error: "images_too_large" }, 413);

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(rawText);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return json({ error: "invalid_body" }, 400);
  }
  const body = rawBody as Record<string, unknown>;
  const images = Array.isArray(body.images) ? body.images.filter(isImageDataUrl) : [];
  if (images.length === 0) return json({ error: "images_required" }, 400);
  if (images.length > MAX_IMAGES) return json({ error: "too_many_images" }, 413);
  const filename = typeof body.filename === "string" ? body.filename.trim().slice(0, 160) : "dokumen";

  const baseUrl = (process.env.KENSHI_LLM_BASE_URL || process.env.COMMANDCODE_BASE_URL || DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, "");
  const apiKey = (process.env.KENSHI_LLM_API_KEY || process.env.COMMANDCODE_API_KEY || "").trim();
  const model = (
    process.env.KENSHI_OCR_MODEL ||
    process.env.KENSHI_LLM_MODEL ||
    DEFAULT_MODEL
  ).trim();
  if (!apiKey) return json({ error: "ocr_not_configured" }, 503);

  const timeoutMs = Math.min(Math.max(Number(process.env.KENSHI_OCR_TIMEOUT_MS) || 45_000, 5_000), 45_000);
  const content: Array<Record<string, unknown>> = [
    {
      type: "text",
      text: `Nama file: ${filename}\nJumlah gambar: ${images.length}. Transkripsikan teks pada gambar berikut. Ingat: balas hanya teks dokumen.`,
    },
    ...images.map((url) => ({ type: "image_url", image_url: { url } })),
  ];
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  const sessionId = typeof body.session_id === "string" ? body.session_id.trim().slice(0, 80) : "";
  if (sessionId) headers["CommandCode-Session-Id"] = sessionId;
  const payload = JSON.stringify({
    model,
    temperature: 0,
    max_tokens: 4000,
    messages: [
      { role: "system", content: OCR_SYSTEM },
      { role: "user", content },
    ],
  });

  // Vision models occasionally return an empty/truncated response under load;
  // one retry (same request, short pause) makes OCR noticeably more reliable.
  let lastError = "ocr_upstream_error";
  let lastStatus = 502;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 700));
    let upstream: Response;
    try {
      upstream = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        body: payload,
      });
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      console.error(`[ocr] Command Code request failed (attempt ${attempt + 1}): ${timedOut ? "timeout" : "network error"}`);
      lastError = timedOut ? "ocr_timeout" : "ocr_unreachable";
      if (timedOut) break;
      continue;
    }

    const raw = await upstream.text();
    if (!upstream.ok) {
      console.error(`[ocr] Command Code returned HTTP ${upstream.status} (attempt ${attempt + 1})`);
      lastError = "ocr_upstream_error";
      lastStatus = upstream.status;
      if (upstream.status === 429 || upstream.status >= 500) continue;
      break;
    }
    let text = "";
    try {
      const parsed = JSON.parse(raw) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      text = stripFence(parsed.choices?.[0]?.message?.content ?? "");
    } catch {
      console.error(`[ocr] Command Code returned non-JSON response (attempt ${attempt + 1})`);
      lastError = "ocr_invalid_response";
      continue;
    }
    if (!text.trim()) {
      console.error(`[ocr] Command Code response had empty text (attempt ${attempt + 1})`);
      lastError = "ocr_empty";
      continue;
    }
    return json({ text: text.slice(0, 60_000), provider: "commandcode", model });
  }
  return json({ error: lastError, ...(lastError === "ocr_upstream_error" ? { status: lastStatus } : {}) }, 502);
}
