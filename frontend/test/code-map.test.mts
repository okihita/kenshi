import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CODE_MAP_ENTRIES,
  CODE_MAP_GROUPS,
  codeMapStats,
  filterCodeMapEntries,
  shortCodePath,
} from "../src/lib/code-map.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

function goRoutes(): string[] {
  const source = read("backend/internal/httpapi/api.go");
  return [...source.matchAll(/mux\.HandleFunc\("(GET|POST|PATCH|DELETE) ([^"]+)"/g)].map(
    (match) => `${match[1]} ${match[2]}`,
  );
}

function symbolPattern(symbol: string): RegExp {
  return new RegExp(`func\\s+(?:\\([^)]*\\)\\s*)?${symbol}\\s*\\(`);
}

test("code map covers every Go API route exactly once", () => {
  const mapped = CODE_MAP_ENTRIES.flatMap((entry) =>
    entry.endpoints.filter((ep) => ep.runtime !== "next").map((ep) => `${ep.method} ${ep.path}`),
  );
  const registered = goRoutes();
  assert.equal(registered.length, 61, "backend registers 61 Go routes");
  assert.equal(mapped.length, new Set(mapped).size, "no duplicate mapped endpoints");
  assert.deepEqual([...mapped].sort(), [...registered].sort());
});

test("every mapped function and route exists in source", () => {
  for (const entry of CODE_MAP_ENTRIES) {
    assert.ok(entry.functions.length > 0, `${entry.id} has functions`);
    assert.ok(entry.endpoints.length > 0, `${entry.id} has endpoints`);
    assert.ok(entry.ui.length > 0, `${entry.id} links to UI`);
    for (const fn of entry.functions) {
      const source = read(fn.file);
      if (fn.layer === "ROUTE") {
        assert.match(source, new RegExp(`export async function ${fn.symbol}\\b`), `${fn.file} exports ${fn.symbol}`);
      } else {
        assert.match(
          source,
          symbolPattern(fn.symbol),
          `${fn.file} defines ${fn.symbol}`,
        );
      }
    }
  }
});

test("Go endpoints are registered literally and Next routes exist", () => {
  const api = read("backend/internal/httpapi/api.go");
  for (const entry of CODE_MAP_ENTRIES) {
    for (const ep of entry.endpoints) {
      if (ep.runtime === "next") {
        assert.match(ep.path, /^\/llm\/(chat|ocr)$/);
        const file = `frontend/src/app${ep.path}/route.ts`;
        assert.ok(fs.existsSync(path.join(root, file)), `${file} exists`);
      } else {
        assert.ok(
          api.includes(`mux.HandleFunc("${ep.method} ${ep.path}"`),
          `${ep.method} ${ep.path} registered in api.go`,
        );
      }
    }
  }
});

test("every UI link resolves to a real App Router page", () => {
  for (const entry of CODE_MAP_ENTRIES) {
    for (const link of entry.ui) {
      const pathname = link.href.split(/[?#]/)[0];
      const pageFile =
        pathname === "/"
          ? "frontend/src/app/page.tsx"
          : `frontend/src/app${pathname.replace(/\/$/, "")}/page.tsx`;
      assert.ok(fs.existsSync(path.join(root, pageFile)), `${link.href} → ${pageFile}`);
    }
  }
});

test("code map filtering narrows by group and query", () => {
  assert.equal(filterCodeMapEntries(CODE_MAP_ENTRIES, "all", "").length, CODE_MAP_ENTRIES.length);
  const sakep = filterCodeMapEntries(CODE_MAP_ENTRIES, "sakep", "");
  assert.ok(sakep.length > 0);
  assert.ok(sakep.every((entry) => entry.group === "sakep"));
  const tax = filterCodeMapEntries(CODE_MAP_ENTRIES, "all", "complianceTax");
  assert.equal(tax.length, 1);
  assert.equal(tax[0].id, "compliance-tax");
  assert.equal(filterCodeMapEntries(CODE_MAP_ENTRIES, "all", "PPh final").some((e) => e.id === "compliance-tax"), true);
  assert.equal(filterCodeMapEntries(CODE_MAP_ENTRIES, "all", "tidak-ada-fungsi-ini").length, 0);
  assert.equal(filterCodeMapEntries(CODE_MAP_ENTRIES, "box", "statements").length, 0);

  const groups = new Set(CODE_MAP_GROUPS.map((group) => group.id));
  for (const entry of CODE_MAP_ENTRIES) assert.ok(groups.has(entry.group), `${entry.id} has a known group`);
  assert.equal(new Set(CODE_MAP_ENTRIES.map((entry) => entry.id)).size, CODE_MAP_ENTRIES.length);
});

test("code map stats and path shortening", () => {
  const stats = codeMapStats();
  assert.equal(stats.flows, CODE_MAP_ENTRIES.length);
  assert.equal(stats.endpoints, 63, "61 Go + /llm/chat + /llm/ocr");
  assert.equal(stats.goEndpoints, 61);
  assert.equal(stats.nextEndpoints, 2);
  assert.ok(stats.functions >= 55);
  assert.ok(stats.links >= 14);
  assert.equal(shortCodePath("backend/internal/app/ask.go"), "internal/app/ask.go");
  assert.equal(shortCodePath("frontend/src/app/llm/chat/route.ts"), "src/app/llm/chat/route.ts");
});
