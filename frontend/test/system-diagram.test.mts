import test from "node:test";
import assert from "node:assert/strict";
import {
  ACCOUNTING_WORKFLOW_MERMAID,
  SYSTEM_ARCHITECTURE_MERMAID,
  SYSTEM_LIMITS,
} from "../src/lib/system-diagram.ts";

test("system-design diagrams are horizontal left-to-right Mermaid flowcharts", () => {
  for (const source of [ACCOUNTING_WORKFLOW_MERMAID, SYSTEM_ARCHITECTURE_MERMAID]) {
    assert.match(source, /^flowchart LR\n/, "diagram starts with horizontal LR flowchart");
    assert.doesNotMatch(source, /\bTB\b|\bTD\b/, "no top-down flowchart direction");
  }
  assert.match(ACCOUNTING_WORKFLOW_MERMAID, /AI Box/);
  assert.match(ACCOUNTING_WORKFLOW_MERMAID, /Gerbang/);
  assert.match(ACCOUNTING_WORKFLOW_MERMAID, /Persetujuan/);
  assert.match(ACCOUNTING_WORKFLOW_MERMAID, /Pembatalan ≤ 24 jam/);
  assert.match(ACCOUNTING_WORKFLOW_MERMAID, /Buku besar/);
  assert.match(ACCOUNTING_WORKFLOW_MERMAID, /classDef gate/);
  assert.match(SYSTEM_ARCHITECTURE_MERMAID, /Mock browser/);
  assert.match(SYSTEM_ARCHITECTURE_MERMAID, /Go API \+ PostgreSQL/);
  assert.match(SYSTEM_ARCHITECTURE_MERMAID, /\/llm\/chat/);
  assert.match(SYSTEM_ARCHITECTURE_MERMAID, /Command Code/);
});

test("system-design limits stay honest about LLM, RAG and Go parity", () => {
  const text = SYSTEM_LIMITS.map((item) => `${item.title} ${item.body}`).join(" ");
  assert.match(text, /Bukan LangGraph, tool calling, atau RAG/);
  assert.match(text, /back-end Go|Backend Go|Go \+ PostgreSQL/i);
  assert.match(text, /compliance\/\*/);
  assert.match(text, /Docker Compose/);
  assert.match(text, /KENSHI_LLM_API_KEY/);
  assert.match(text, /\/llm\/ocr/);
  assert.equal(SYSTEM_LIMITS.length, 4);
});
