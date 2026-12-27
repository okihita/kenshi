// Server-side bridge between the grounded chat and Command Code's
// OpenAI-compatible Provider API. The API key stays in .env.local (server
// only, never NEXT_PUBLIC_*) and is never sent to the browser.
//
// The deterministic ledger engine still computes every figure, source,
// action and refusal. This route only asks the model to phrase that official
// answer (plus a compact snapshot of the demo ledger) in natural Indonesian;
// any failure makes the client keep the deterministic answer.

import { checkRateLimit, clientIp } from "@/lib/rate-limit";

const DEFAULT_BASE_URL = "https://api.commandcode.ai/provider/v1";
const DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash";
const RATE_LIMIT_PER_MIN = 15;
const RATE_WINDOW_MS = 60_000;

const LEDGER_SYSTEM = `Kamu adalah "Asisten buku besar" di Kenshi, aplikasi pembukuan AI untuk UMKM Indonesia (SAK EP).

Gaya bahasa:
- Sederhana, langsung ke inti, mudah dipindai. Bahasa Indonesia yang jelas dan alami.
- Dilarang memakai em dash (—), en dash (–), emoji, judul markdown, atau tabel.
- Gunakan daftar poin (- ...) jika ada 2 atau lebih fakta/rincian.
- Gunakan **tebal** untuk angka utama, kesimpulan, atau nama metrik. Gunakan *miring* seperlunya untuk penekanan ringan atau status.

Aturan wajib:
1. Jawab pertanyaan pengguna HANYA memakai "jawaban_resmi", "konteks_resmi", dan "data_buku_besar" pada pesan pengguna.
2. Jangan mengarang angka, persentase, nama akun, ID jurnal, atau fakta baru. Salin semua nominal Rupiah dan persentase persis seperti jawaban_resmi (contoh: **Rp46.555.000**, **80,8%**).
3. Jika jawaban_resmi menolak permintaan (menulis/mengubah/memposting atau di luar topik pembukuan), pertahankan penolakan itu; jangan memenuhi permintaan terlarang.
4. Jawab maksimal 110 kata. Jangan menyebut dirimu model AI, LLM, atau provider; cukup gunakan sudut pandang Asisten.
5. Balas HANYA JSON valid berbentuk {"answer":"..."} tanpa teks lain.`;

const REPORT_SYSTEM = `Kamu adalah "Asisten laporan" di Kenshi, aplikasi pelaporan keuangan SAK EP untuk UMKM Indonesia.

Gaya bahasa:
- Sederhana, langsung ke inti, mudah dipindai. Bahasa Indonesia yang jelas dan alami.
- Dilarang memakai em dash (—), en dash (–), emoji, judul markdown, atau tabel.
- Gunakan daftar poin (- ...) jika ada 2 atau lebih fakta/rincian.
- Gunakan **tebal** untuk angka utama, kesimpulan, atau nama metrik. Gunakan *miring* seperlunya untuk penekanan ringan atau status.

Aturan wajib:
1. Jawab pertanyaan pengguna HANYA memakai "jawaban_resmi", "konteks_resmi", dan "data_buku_besar" pada pesan pengguna.
2. Jangan mengarang angka, persentase, nama akun, ID jurnal, sitasi, atau fakta baru. Salin semua nominal Rupiah dan persentase persis seperti jawaban_resmi (contoh: **Rp46.555.000**, **80,8%**).
3. Jangan mengubah angka laporan, memposting jurnal, atau memberi nasihat pajak/audit/hukum; pertahankan disclaimer pada konteks_resmi.
4. Jika jawaban_resmi menolak pertanyaan atau menyatakan data tidak tersedia, pertahankan jawaban itu.
5. Jawab maksimal 110 kata. Jangan menyebut dirimu model AI, LLM, atau provider; cukup sudut pandang Asisten.
6. Balas HANYA JSON valid berbentuk {"answer":"..."} tanpa teks lain.`;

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

function parseAnswer(content: string): string | null {
  const cleaned = stripFence(content);
  const candidates = [cleaned];
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first >= 0 && last > first) candidates.push(cleaned.slice(first, last + 1));
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as { answer?: unknown };
      if (typeof parsed.answer === "string" && parsed.answer.trim()) {
        return parsed.answer
          .trim()
          .replace(/\s*[—–]\s*/g, ", ")
          .slice(0, 4000);
      }
    } catch {
      // try next candidate
    }
  }
  return null;
}

export async function POST(request: Request): Promise<Response> {
  const rl = checkRateLimit(`chat:${clientIp(request)}`, RATE_LIMIT_PER_MIN, RATE_WINDOW_MS);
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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return json({ error: "invalid_body" }, 400);
  }
  const body = rawBody as Record<string, unknown>;
  const mode = body.mode === "report" ? "report" : "ledger";
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 800) : "";
  const official = typeof body.official === "string" ? body.official.trim().slice(0, 6000) : "";
  if (!question || !official) return json({ error: "question_and_official_required" }, 400);

  let details: string | null = null;
  if (body.details !== undefined && body.details !== null) {
    try {
      details = JSON.stringify(body.details);
    } catch {
      details = null;
    }
    if (details && details.length > 60_000) return json({ error: "details_too_large" }, 413);
  }
  let snapshot: string | null = null;
  if (body.snapshot !== undefined && body.snapshot !== null) {
    try {
      snapshot = JSON.stringify(body.snapshot);
    } catch {
      snapshot = null;
    }
    if (snapshot && snapshot.length > 120_000) return json({ error: "snapshot_too_large" }, 413);
  }

  const baseUrl = (process.env.KENSHI_LLM_BASE_URL || process.env.COMMANDCODE_BASE_URL || DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, "");
  const apiKey = (process.env.KENSHI_LLM_API_KEY || process.env.COMMANDCODE_API_KEY || "").trim();
  const model = (process.env.KENSHI_LLM_MODEL || DEFAULT_MODEL).trim();
  if (!apiKey) return json({ error: "llm_not_configured" }, 503);

  const timeoutMs = Math.min(Math.max(Number(process.env.KENSHI_LLM_TIMEOUT_MS) || 20_000, 3_000), 45_000);
  const payload = {
    pertanyaan: question,
    jawaban_resmi: official,
    konteks_resmi: details ? JSON.parse(details) : null,
    data_buku_besar: snapshot ? JSON.parse(snapshot) : null,
  };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  const sessionId = typeof body.session_id === "string" ? body.session_id.trim().slice(0, 80) : "";
  if (sessionId) headers["CommandCode-Session-Id"] = sessionId;

  let upstream: Response;
  try {
    upstream = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 1200,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: mode === "report" ? REPORT_SYSTEM : LEDGER_SYSTEM },
          { role: "user", content: JSON.stringify(payload) },
        ],
      }),
    });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    console.error(`[llm] Command Code request failed: ${timedOut ? "timeout" : "network error"}`);
    return json({ error: timedOut ? "llm_timeout" : "llm_unreachable" }, 502);
  }

  const raw = await upstream.text();
  if (!upstream.ok) {
    console.error(`[llm] Command Code returned HTTP ${upstream.status}`);
    return json({ error: "llm_upstream_error", status: upstream.status }, 502);
  }
  let content = "";
  try {
    const parsed = JSON.parse(raw) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    content = parsed.choices?.[0]?.message?.content ?? "";
  } catch {
    console.error("[llm] Command Code returned non-JSON response");
    return json({ error: "llm_invalid_response" }, 502);
  }
  const answer = parseAnswer(content);
  if (!answer) {
    console.error("[llm] Command Code response did not contain a JSON answer");
    return json({ error: "llm_invalid_answer" }, 502);
  }
  return json({ answer, provider: "commandcode", model });
}
