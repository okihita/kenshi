// Optional Command Code LLM refinement for the grounded chats.
//
// The deterministic engine remains the source of truth for every number,
// citation, action and refusal. This helper sends that official answer (plus
// a compact demo-ledger snapshot in mock mode) to the same-origin server route
// `/llm/chat`, which holds the Command Code key. Any failure returns null and
// the caller keeps the deterministic answer unchanged.

import { isMockData, type AskContext } from "./api";
import { buildChatSnapshot } from "./mock/engine";

export type LlmMode = "ledger" | "report";

export interface LlmRefinement {
  answer: string;
  provider: "commandcode";
  model: string;
}

const SESSION_KEY = "kenshi.llm.session";
let llmDisabled = false;

function sessionId(): string {
  if (typeof window === "undefined") return "";
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `kenshi-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

export async function refineGroundedAnswer({
  mode,
  question,
  official,
  details,
  context,
}: {
  mode: LlmMode;
  question: string;
  official: string;
  details?: unknown;
  context?: AskContext | null;
}): Promise<LlmRefinement | null> {
  if (typeof window === "undefined" || llmDisabled) return null;
  let snapshot: unknown = null;
  if (isMockData()) {
    try {
      snapshot = buildChatSnapshot();
    } catch {
      snapshot = null;
    }
  }
  try {
    const res = await fetch("/llm/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(26_000),
      body: JSON.stringify({
        mode,
        question,
        official,
        details: details ?? null,
        snapshot,
        session_id: sessionId(),
        context: context ?? null,
      }),
    });
    if (res.status === 503) {
      // No key / not configured on this server: stay deterministic for the rest of the page session.
      llmDisabled = true;
      return null;
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { answer?: unknown; model?: unknown };
    if (typeof data.answer !== "string" || !data.answer.trim()) return null;
    return {
      answer: data.answer.trim(),
      provider: "commandcode",
      model: typeof data.model === "string" ? data.model : "",
    };
  } catch {
    return null;
  }
}
