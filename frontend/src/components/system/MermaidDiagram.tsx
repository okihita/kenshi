"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { Skeleton } from "@/components/ui";

type State = { status: "loading" } | { status: "ready"; svg: string } | { status: "error"; message: string };

/**
 * Renders one Mermaid flowchart source in the browser. `mermaid` is loaded
 * only when the component mounts (dynamic import), so the parser/layout chunk
 * stays out of the shared bundle and never runs during prerender.
 */
export default function MermaidDiagram({
  id,
  source,
  description,
  caption,
}: {
  id: string;
  source: string;
  description: string;
  caption: ReactNode;
}) {
  const rawId = useId();
  const renderId = `kenshi-${id}-${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mod = await import("mermaid");
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          fontFamily: '"IBM Plex Sans", ui-sans-serif, system-ui, sans-serif',
          themeVariables: {
            fontFamily: '"IBM Plex Sans", ui-sans-serif, system-ui, sans-serif',
            fontSize: "13px",
            primaryColor: "#ffffff",
            primaryTextColor: "#0d2137",
            primaryBorderColor: "#bcc8d2",
            lineColor: "#6b7c8c",
            secondaryColor: "#f1f3f2",
            tertiaryColor: "#e9edec",
            edgeLabelBackground: "#ffffff",
            clusterBkg: "#f5f7f7",
            clusterBorder: "#dde3e8",
          },
          flowchart: {
            useMaxWidth: true,
            curve: "rounded",
            nodeSpacing: 22,
            rankSpacing: 36,
            padding: 8,
          },
        });
        const { svg } = await mermaid.render(renderId, source);
        if (!cancelled) setState({ status: "ready", svg });
      } catch (e) {
        if (!cancelled) {
          setState({
            status: "error",
            message: e instanceof Error ? e.message : "Diagram Mermaid gagal dirender.",
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [renderId, source]);

  return (
    <div data-slot="system-mermaid" data-diagram-id={id} data-mermaid-status={state.status}>
      <div className="overflow-x-auto rounded-xl border border-line bg-paper/40">
        <div className="flex min-h-[300px] min-w-[720px] items-center justify-center px-3 py-4 sm:min-w-0 sm:px-5 sm:py-5">
          {state.status === "ready" ? (
            <div
              role="img"
              aria-label={description}
              data-slot="mermaid-diagram"
              className="w-full [&_svg]:mx-auto [&_svg]:block [&_svg]:h-auto [&_svg]:max-w-full"
              dangerouslySetInnerHTML={{ __html: state.svg }}
            />
          ) : state.status === "error" ? (
            <div role="alert" className="max-w-lg px-4 py-6 text-center">
              <p className="text-[13px] font-medium text-rust-ink">Diagram Mermaid tidak dapat ditampilkan.</p>
              <p className="mt-1.5 text-[12px] leading-relaxed text-muted">
                Kode sumber diagram tetap tersedia di bagian &ldquo;Lihat kode Mermaid&rdquo; di bawah.
              </p>
              <p className="mt-2 font-mono text-[10.5px] text-muted">{state.message}</p>
            </div>
          ) : (
            <div className="w-full max-w-3xl space-y-3" aria-hidden="true">
              <Skeleton className="mx-auto h-12 w-3/4 rounded-lg" />
              <Skeleton className="mx-auto h-12 w-1/2 rounded-lg" />
              <Skeleton className="mx-auto h-12 w-3/4 rounded-lg" />
            </div>
          )}
        </div>
      </div>

      <p className="sr-only">{description}</p>
      <p className="mt-3 text-[12px] leading-relaxed text-muted">{caption}</p>

      <details className="mt-3 rounded-lg border border-line bg-card px-3.5 py-2.5 text-[12px]">
        <summary className="cursor-pointer select-none font-medium text-ink-soft">Lihat kode Mermaid</summary>
        <pre
          data-slot="mermaid-source"
          className="mt-2.5 overflow-x-auto rounded-md bg-paper p-3 font-mono text-[11px] leading-relaxed text-ink-soft"
        >
          {source}
        </pre>
      </details>
    </div>
  );
}
