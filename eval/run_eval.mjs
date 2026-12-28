#!/usr/bin/env node
/**
 * 2-Stage Double-Blind Eval Harness for Kenshi.
 * - Stage 1: verifies all sample files on disk and SHA-256 checksums from manifest.json.
 * - Stage 2A: runs deterministic Go eval (backend/cmd/eval, 25 golden cases).
 * - Stage 2B: runs blind holdout classification against configured LLM (KENSHI_LLM_* in frontend/.env.local).
 *
 * Usage: node eval/run_eval.mjs
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const root = process.cwd();

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    out[key] = val;
  }
  return out;
}

function sha256(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function runStage1() {
  const manifestPath = path.join(root, "frontend/public/samples/seed/manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  let ok = 0;
  let total = 0;
  for (const [name, meta] of Object.entries(manifest)) {
    total++;
    const full = path.join(root, "frontend/public/samples/seed", name);
    if (!fs.existsSync(full)) {
      console.log(`  FAIL missing ${name}`);
      continue;
    }
    const got = sha256(full);
    if (got !== meta.sha256) {
      console.log(`  FAIL sha256 mismatch ${name}`);
      continue;
    }
    ok++;
  }
  const extraDir = path.join(root, "frontend/public/samples");
  const extras = fs.readdirSync(extraDir).filter((f) => /\.(pdf|jpg|png|docx)$/i.test(f));
  console.log(`Stage 1 (Seed fixtures SHA-256): ${ok}/${total} verified (+${extras.length} messy samples present)`);
  return { ok, total, passed: ok === total };
}

function runStage2Go() {
  const goBin = fs.existsSync("/Users/okihita/sdk/go1.27.5/bin/go")
    ? "/Users/okihita/sdk/go1.27.5/bin/go"
    : "go";
  const output = execSync(`${goBin} run ./cmd/eval`, {
    cwd: path.join(root, "backend"),
    encoding: "utf8",
  });
  console.log("\nStage 2A (Deterministic Go Engine):");
  console.log(output.trim());
  return { passed: output.includes("25/25") };
}

async function runStage2LLM() {
  const env = { ...loadEnvFile(path.join(root, "frontend/.env.local")), ...process.env };
  const baseUrl = (env.KENSHI_LLM_BASE_URL || "").replace(/\/+$/, "");
  const apiKey = env.KENSHI_LLM_API_KEY || "";
  const model = env.KENSHI_LLM_MODEL || "";

  if (!baseUrl || !apiKey || !model) {
    console.log("\nStage 2B (Double-Blind LLM Holdout): SKIPPED (KENSHI_LLM_* not configured)");
    return { ok: 0, total: 0, skipped: true };
  }

  const cases = JSON.parse(fs.readFileSync(path.join(root, "eval/stage2_journal.json"), "utf8"));
  console.log(`\nStage 2B (Double-Blind LLM Holdout · ${model}):`);

  let dirOk = 0;
  let amtOk = 0;
  let acctOk = 0;

  for (const tc of cases) {
    const prompt = [
      "Classify this Indonesian SMB transaction document into strict JSON only:",
      '{"direction":"in"|"out","amount":<integer rupiah>,"account_code":"<one of: 4-1000, 5-1000, 6-1000, 6-2000, 6-3000, 6-4000>"}',
      "Account guide: 4-1000=Penjualan/Pendapatan, 5-1000=Bahan baku/HPP, 6-1000=Sewa, 6-2000=Listrik/Air/Internet/Utilitas, 6-3000=Gaji & upah, 6-4000=Beban lain.",
      "Document:",
      tc.raw_text,
    ].join("\n");

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (!res.ok) {
      console.log(`  ERR  ${tc.id}: HTTP ${res.status}`);
      continue;
    }
    const json = await res.json();
    const text = json?.choices?.[0]?.message?.content ?? "";
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) {
      console.log(`  FAIL ${tc.id}: non-JSON response`);
      continue;
    }
    const parsed = JSON.parse(match[0]);
    const dPass = parsed.direction === tc.expected.direction;
    const aPass = Number(parsed.amount) === tc.expected.amount;
    const cPass = parsed.account_code === tc.expected.account_code;
    if (dPass) dirOk++;
    if (aPass) amtOk++;
    if (cPass) acctOk++;
    const mark = dPass && aPass && cPass ? "PASS" : "DIFF";
    console.log(
      `  ${mark} ${tc.id}: dir=${parsed.direction}(${tc.expected.direction}) amt=${parsed.amount}(${tc.expected.amount}) acct=${parsed.account_code}(${tc.expected.account_code})`,
    );
  }

  console.log(`  Direction accuracy : ${dirOk}/${cases.length}`);
  console.log(`  Amount accuracy    : ${amtOk}/${cases.length}`);
  console.log(`  Account accuracy   : ${acctOk}/${cases.length}`);
  return { ok: acctOk, total: cases.length, dirOk, amtOk, acctOk, skipped: false };
}

(async () => {
  const s1 = runStage1();
  const s2a = runStage2Go();
  const s2b = await runStage2LLM();
  if (!s1.passed || !s2a.passed || (!s2b.skipped && s2b.ok < s2b.total)) {
    process.exitCode = 1;
  }
})();
