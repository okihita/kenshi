"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { BoxAnalysis, type AnalysisTab } from "@/components/box/BoxAnalysis";
import { BoxHistory } from "@/components/box/BoxHistory";
import { BoxWorkbench } from "@/components/box/BoxWorkbench";
import { ManualEntryPanel } from "@/components/box/ManualEntryPanel";
import {
  Badge,
  Button,
  Drawer,
  EmptyState,
  ErrorBox,
  Input,
  Kicker,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Segmented,
  cx,
} from "@/components/ui";
import { Pagination } from "@/components/Pagination";
import { useApi } from "@/lib/hooks";
import { formatDate, formatDateTime, formatIDR } from "@/lib/format";
import { docKindTone, kindLabel } from "@/lib/labels";
import {
  DEFAULT_DOC_PAGE_SIZE,
  DOC_PAGE_SIZES,
  DOC_SORTS,
  DOC_SORT_LABELS,
  documentKinds,
  filterAndSortDocuments,
  sliceDocuments,
  type DocPageSize,
  type DocSort,
} from "@/lib/documents";
import {
  DEFAULT_ROW_PAGE_SIZE,
  ROW_PAGE_SIZES,
  ROW_STATUS_FILTERS,
  ROW_STATUS_LABELS,
  sliceRows,
  type RowPageSize,
  type RowStatusFilter,
} from "@/lib/rows";
import {
  BOX_ANALYSIS_WIDTH,
  BOX_HISTORY_DEFAULT_WIDTH,
  BOX_HISTORY_MIN_WIDTH,
  BOX_HISTORY_WIDTH_STORAGE_KEY,
  BOX_WIDE_MIN_WIDTH,
  boxLayoutForWidth,
  clampBoxHistoryWidth,
  maxBoxHistoryWidth,
  parseStoredBoxHistoryWidth,
  type BoxLayout,
} from "@/lib/box-view";
import { isMockData } from "@/lib/api";
import type { Document, Overview, RunResult, SourceItem } from "@/lib/api";

const NO_DOCUMENTS: Document[] = [];
const NO_ITEMS: SourceItem[] = [];

type CompactTab = "history" | "workbench" | "analysis";

// Layout effect on the client, plain effect during SSR (no hydration warning).
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export default function BoxPage() {
  const docsApi = useApi<{ documents: Document[] }>("/api/documents");
  const itemsApi = useApi<{ items: SourceItem[] }>("/api/source-items?limit=200");
  const overviewApi = useApi<Overview>("/api/overview");

  const workspaceRef = useRef<HTMLDivElement>(null);
  const [boxLayout, setBoxLayout] = useState<BoxLayout>("wide");
  const [workspaceWidth, setWorkspaceWidth] = useState(0);
  // Document Y of the workspace top, so the wide rail can end at the browser bottom.
  const [workspaceTop, setWorkspaceTop] = useState(0);
  // Riwayat rail width: default 280px, draggable on wide layouts and saved as a
  // user preference; compact tabs ignore it until a wide container returns.
  const [historyWidth, setHistoryWidth] = useState(BOX_HISTORY_DEFAULT_WIDTH);
  const [resizingHistory, setResizingHistory] = useState(false);
  const historyWidthRef = useRef(BOX_HISTORY_DEFAULT_WIDTH);
  const historyDragRef = useRef<{ pointerId: number; offset: number } | null>(null);
  const [compactTab, setCompactTab] = useState<CompactTab>("workbench");
  const [inputMode, setInputMode] = useState<"auto" | "manual">("auto");
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const mode = new URLSearchParams(window.location.search).get("mode");
      if (mode === "manual") setInputMode("manual");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  const [analysisTab, setAnalysisTab] = useState<AnalysisTab>("doc");
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  // When a wide workspace narrows (e.g. Tanya panel docked), keep the user's
  // context by opening the Hasil tab if they were looking at a document/result.
  const prevLayoutRef = useRef<BoxLayout>("wide");

  // Selected document for the right analysis pane (?doc=DOC-…). The full
  // searchable library is progressive disclosure behind a drawer (lib=1).
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [rowsOpen, setRowsOpen] = useState(false);
  const [docDrawerOpen, setDocDrawerOpen] = useState(false);
  const [urlRestored, setUrlRestored] = useState(false);
  const docSearchRef = useRef<HTMLInputElement>(null);
  // A just-ingested document is auto-selected before the documents/items hooks
  // finish reloading; don't treat it as a stale ?doc= id during that window.
  const recentIngestRef = useRef<string | null>(null);

  // Document library filter/sort/pagination state (only shown inside "Semua dokumen").
  const [docQuery, setDocQuery] = useState("");
  const [docKind, setDocKind] = useState("all");
  const [docSort, setDocSort] = useState<DocSort>("newest");
  const [docPage, setDocPage] = useState(1);
  const [docPer, setDocPer] = useState<DocPageSize>(DEFAULT_DOC_PAGE_SIZE);

  // Global parsed-rows filter/pagination state (only shown inside "Baris terbaca").
  const [rowStatus, setRowStatus] = useState<RowStatusFilter>("all");
  const [rowPage, setRowPage] = useState(1);
  const [rowPer, setRowPer] = useState<RowPageSize>(DEFAULT_ROW_PAGE_SIZE);

  const overview = overviewApi.data;
  const unprocessed = overview?.unprocessed_items ?? 0;
  const pending = overview?.pending_count ?? 0;
  const documents = useMemo(() => docsApi.data?.documents ?? NO_DOCUMENTS, [docsApi.data]);
  const items = useMemo(() => itemsApi.data?.items ?? NO_ITEMS, [itemsApi.data]);
  const historyDocuments = useMemo(() => filterAndSortDocuments(documents), [documents]);
  const docKinds = useMemo(() => documentKinds(documents), [documents]);
  // Keep a restored kind until the documents arrive, then fall back to "all"
  // if it no longer exists (e.g. stale shared link after a demo reset).
  const activeDocKind =
    docKind === "all" || docKinds.length === 0 || docKinds.some((k) => k.kind === docKind) ? docKind : "all";
  const docLibrary = useMemo(
    () =>
      sliceDocuments(documents, {
        query: docQuery,
        kind: activeDocKind,
        sort: docSort,
        page: docPage,
        pageSize: docPer,
      }),
    [documents, docQuery, activeDocKind, docSort, docPage, docPer],
  );
  const rowLibrary = useMemo(
    () =>
      sliceRows(items, {
        status: rowStatus,
        page: rowPage,
        pageSize: rowPer,
      }),
    [items, rowStatus, rowPage, rowPer],
  );
  const hasRowFilter = rowStatus !== "all";
  const selectedDoc = selectedDocId ? (documents.find((d) => d.id === selectedDocId) ?? null) : null;
  const docItems = selectedDoc ? items.filter((it) => it.document_id === selectedDoc.id) : [];
  const maxHistoryWidth = maxBoxHistoryWidth(workspaceWidth);
  const effectiveHistoryWidth = clampBoxHistoryWidth(historyWidth, workspaceWidth);

  const persistHistoryWidth = (value: number) => {
    try {
      window.localStorage.setItem(BOX_HISTORY_WIDTH_STORAGE_KEY, String(value));
    } catch {
      // Storage can be unavailable (private mode/quota); the width still works for this session.
    }
  };

  // Container width decides between the three zones and the compact tabbed
  // layout — the sidebar and Tanya panel change available width, not the viewport.
  useIsoLayoutEffect(() => {
    const el = workspaceRef.current;
    if (!el) return;
    const update = () => {
      const width = el.clientWidth;
      if (width <= 0) return;
      const top = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY));
      setWorkspaceWidth(width);
      setWorkspaceTop((prev) => (prev === top ? prev : top));
      setBoxLayout(boxLayoutForWidth(width));
      // If the layout flips to compact mid-drag, end the drag and keep the width.
      if (width < BOX_WIDE_MIN_WIDTH && historyDragRef.current) {
        historyDragRef.current = null;
        setResizingHistory(false);
        persistHistoryWidth(historyWidthRef.current);
      }
    };
    update();
    // ResizeObserver covers sidebar/Tanya-panel toggles without a window resize;
    // the resize listener also works where rAF-driven observers are throttled.
    window.addEventListener("resize", update);
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => {
        observer.disconnect();
        window.removeEventListener("resize", update);
      };
    }
    return () => window.removeEventListener("resize", update);
  }, []);

  // Restore the saved Riwayat rail width before paint (SSR keeps the default).
  useIsoLayoutEffect(() => {
    try {
      const stored = parseStoredBoxHistoryWidth(window.localStorage.getItem(BOX_HISTORY_WIDTH_STORAGE_KEY));
      if (stored !== null) setHistoryWidth(stored);
    } catch {
      // ignore unavailable storage
    }
  }, []);

  useIsoLayoutEffect(() => {
    historyWidthRef.current = effectiveHistoryWidth;
  }, [effectiveHistoryWidth]);

  // While dragging the handle, keep the whole page from selecting text or
  // showing a text cursor.
  useEffect(() => {
    if (!resizingHistory) return;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
    };
  }, [resizingHistory]);

  // Restore URL state after mount (localStorage-safe timer, same pattern as
  // other client-only restores; SSR keeps the defaults).
  useEffect(() => {
    const id = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const query = params.get("docQ");
      if (query) setDocQuery(query);
      const kind = params.get("docKind");
      if (kind) setDocKind(kind);
      const sort = params.get("docSort");
      if (sort && (DOC_SORTS as readonly string[]).includes(sort)) setDocSort(sort as DocSort);
      const per = Number(params.get("docPer"));
      if ((DOC_PAGE_SIZES as readonly number[]).includes(per)) setDocPer(per as DocPageSize);
      const page = Number(params.get("docPage"));
      if (Number.isFinite(page) && page >= 1) setDocPage(Math.trunc(page));
      const doc = params.get("doc");
      if (doc) {
        setSelectedDocId(doc);
        setAnalysisTab("doc");
        setCompactTab("analysis");
      }
      const legacyLibrary =
        params.has("docQ") ||
        params.has("docKind") ||
        params.has("docSort") ||
        params.has("docPer") ||
        params.has("docPage");
      setLibraryOpen(params.get("lib") === "1" || legacyLibrary);
      const rStatus = params.get("rowStatus");
      if (rStatus && (ROW_STATUS_FILTERS as readonly string[]).includes(rStatus)) {
        setRowStatus(rStatus as RowStatusFilter);
      }
      const rPer = Number(params.get("rowPer"));
      if ((ROW_PAGE_SIZES as readonly number[]).includes(rPer)) setRowPer(rPer as RowPageSize);
      const rPage = Number(params.get("rowPage"));
      if (Number.isFinite(rPage) && rPage >= 1) setRowPage(Math.trunc(rPage));
      const legacyRows = params.has("rowStatus") || params.has("rowPer") || params.has("rowPage");
      setRowsOpen(params.get("rows") === "1" || legacyRows);
      setUrlRestored(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  // Keep the focused context when a wide workspace narrows (e.g. Tanya docked):
  // open Hasil if a document or result was being shown, otherwise stay on Unggah.
  useEffect(() => {
    const prev = prevLayoutRef.current;
    prevLayoutRef.current = boxLayout;
    if (!urlRestored || boxLayout !== "compact" || prev !== "wide") return;
    const keepAnalysis =
      (analysisTab === "result" && runResult !== null) ||
      (selectedDocId !== null && analysisTab === "doc");
    if (!keepAnalysis) return;
    const id = window.setTimeout(() => setCompactTab("analysis"), 0);
    return () => window.clearTimeout(id);
  }, [boxLayout, urlRestored, analysisTab, runResult, selectedDocId]);

  // Keep pagination in range when filtering shrinks the result set or a
  // deep-linked page is past the last page.
  useEffect(() => {
    if (!urlRestored || !docsApi.data || docPage === docLibrary.page) return;
    const id = window.setTimeout(() => setDocPage(docLibrary.page), 0);
    return () => window.clearTimeout(id);
  }, [urlRestored, docsApi.data, docPage, docLibrary.page]);

  useEffect(() => {
    if (!urlRestored || !itemsApi.data || rowPage === rowLibrary.page) return;
    const id = window.setTimeout(() => setRowPage(rowLibrary.page), 0);
    return () => window.clearTimeout(id);
  }, [urlRestored, itemsApi.data, rowPage, rowLibrary.page]);

  // A stale ?doc= id (after a reset, say) shouldn't keep an empty analysis pane linked.
  // Skip while data is reloading or while a freshly ingested doc is still arriving.
  useEffect(() => {
    if (!urlRestored || !docsApi.data || !selectedDocId) return;
    if (documents.some((d) => d.id === selectedDocId)) {
      if (recentIngestRef.current === selectedDocId) recentIngestRef.current = null;
      return;
    }
    if (docsApi.loading || recentIngestRef.current === selectedDocId) return;
    const id = window.setTimeout(() => {
      setSelectedDocId(null);
      setDocDrawerOpen(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [urlRestored, docsApi.data, docsApi.loading, selectedDocId, documents]);

  useEffect(() => {
    if (!libraryOpen) return;
    const id = window.setTimeout(() => docSearchRef.current?.focus(), 60);
    return () => window.clearTimeout(id);
  }, [libraryOpen]);

  // Mirror the progressive state into the URL. Filter params are only written
  // while their drawer is open (legacy shared links still restore + open on
  // load), so closing a drawer leaves a clean ?doc=… link.
  useEffect(() => {
    if (!urlRestored || !docsApi.data || !itemsApi.data) return;
    const params = new URLSearchParams(window.location.search);
    if (selectedDocId) params.set("doc", selectedDocId);
    else params.delete("doc");

    if (libraryOpen) {
      params.set("lib", "1");
      const query = docQuery.trim();
      if (query) params.set("docQ", query);
      else params.delete("docQ");
      if (activeDocKind !== "all") params.set("docKind", activeDocKind);
      else params.delete("docKind");
      if (docSort !== "newest") params.set("docSort", docSort);
      else params.delete("docSort");
      if (docPer !== DEFAULT_DOC_PAGE_SIZE) params.set("docPer", String(docPer));
      else params.delete("docPer");
      if (docLibrary.page > 1) params.set("docPage", String(docLibrary.page));
      else params.delete("docPage");
    } else {
      params.delete("lib");
      params.delete("docQ");
      params.delete("docKind");
      params.delete("docSort");
      params.delete("docPer");
      params.delete("docPage");
    }

    if (rowsOpen) {
      params.set("rows", "1");
      if (rowStatus !== "all") params.set("rowStatus", rowStatus);
      else params.delete("rowStatus");
      if (rowPer !== DEFAULT_ROW_PAGE_SIZE) params.set("rowPer", String(rowPer));
      else params.delete("rowPer");
      if (rowLibrary.page > 1) params.set("rowPage", String(rowLibrary.page));
      else params.delete("rowPage");
    } else {
      params.delete("rows");
      params.delete("rowStatus");
      params.delete("rowPer");
      params.delete("rowPage");
    }

    const qs = params.toString();
    const next = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (next !== current) window.history.replaceState(window.history.state, "", next);
  }, [
    urlRestored,
    docsApi.data,
    itemsApi.data,
    selectedDocId,
    libraryOpen,
    docQuery,
    activeDocKind,
    docSort,
    docPer,
    docLibrary.page,
    rowsOpen,
    rowStatus,
    rowPer,
    rowLibrary.page,
  ]);

  const changeRowStatus = (value: string) => {
    if ((ROW_STATUS_FILTERS as readonly string[]).includes(value)) setRowStatus(value as RowStatusFilter);
    setRowPage(1);
  };
  const changeRowPer = (value: string) => {
    const size = Number(value);
    if ((ROW_PAGE_SIZES as readonly number[]).includes(size)) setRowPer(size as RowPageSize);
    setRowPage(1);
  };
  const changeDocQuery = (value: string) => {
    setDocQuery(value);
    setDocPage(1);
  };
  const changeDocKind = (value: string) => {
    setDocKind(value);
    setDocPage(1);
  };
  const changeDocSort = (value: string) => {
    if ((DOC_SORTS as readonly string[]).includes(value)) setDocSort(value as DocSort);
    setDocPage(1);
  };
  const changeDocPer = (value: string) => {
    const size = Number(value);
    if ((DOC_PAGE_SIZES as readonly number[]).includes(size)) setDocPer(size as DocPageSize);
    setDocPage(1);
  };
  const resetDocFilters = () => {
    setDocQuery("");
    setDocKind("all");
    setDocPage(1);
  };

  const applyHistoryWidth = (raw: number, persist: boolean) => {
    const workspace = workspaceRef.current?.clientWidth ?? workspaceWidth;
    const next = clampBoxHistoryWidth(raw, workspace);
    historyWidthRef.current = next;
    setHistoryWidth(next);
    if (persist) persistHistoryWidth(next);
  };

  const handleHistoryPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (boxLayout !== "wide") return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const workspace = workspaceRef.current;
    if (!workspace) return;
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    historyDragRef.current = {
      pointerId: e.pointerId,
      offset: e.clientX - workspace.getBoundingClientRect().left - effectiveHistoryWidth,
    };
    setResizingHistory(true);
  };

  const handleHistoryPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = historyDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const next = clampBoxHistoryWidth(
      e.clientX - workspace.getBoundingClientRect().left - drag.offset,
      workspace.clientWidth,
    );
    historyWidthRef.current = next;
    setHistoryWidth(next);
  };

  const endHistoryResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = historyDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    historyDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setResizingHistory(false);
    persistHistoryWidth(historyWidthRef.current);
  };

  const handleHistoryKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 8 : 16;
    let next: number | null = null;
    if (e.key === "ArrowLeft") next = effectiveHistoryWidth - step;
    else if (e.key === "ArrowRight") next = effectiveHistoryWidth + step;
    else if (e.key === "Home") next = BOX_HISTORY_MIN_WIDTH;
    else if (e.key === "End") next = maxHistoryWidth;
    else return;
    e.preventDefault();
    applyHistoryWidth(next, true);
  };

  const resetHistoryWidth = () => {
    applyHistoryWidth(BOX_HISTORY_DEFAULT_WIDTH, true);
  };

  // Selecting a document fills the right analysis zone; on compact widths it
  // switches to the Hasil tab so the choice has a visible outcome.
  const selectDocument = (id: string) => {
    setSelectedDocId(id);
    setDocDrawerOpen(false);
    setAnalysisTab("doc");
    if (boxLayout === "compact") setCompactTab("analysis");
  };
  const selectDocumentFromLibrary = (id: string) => {
    setLibraryOpen(false);
    selectDocument(id);
  };

  // A fresh ingest auto-selects the new document, clears old filters and the
  // previous run summary, and keeps the workbench visible for the next step.
  const handleIngested = (documentId: string) => {
    recentIngestRef.current = documentId;
    setRunResult(null);
    setSelectedDocId(documentId);
    setDocDrawerOpen(false);
    setLibraryOpen(false);
    setRowsOpen(false);
    setDocQuery("");
    setDocKind("all");
    setDocSort("newest");
    setDocPer(DEFAULT_DOC_PAGE_SIZE);
    setDocPage(1);
    setRowStatus("all");
    setRowPer(DEFAULT_ROW_PAGE_SIZE);
    setRowPage(1);
    setAnalysisTab("doc");
  };

  const handleRunComplete = (result: RunResult) => {
    setRunResult(result);
    setAnalysisTab("result");
    if (boxLayout === "compact") setCompactTab("analysis");
  };
  const showResult = () => {
    setAnalysisTab("result");
    if (boxLayout === "compact") setCompactTab("analysis");
  };

  const historyPanel = (
    <BoxHistory
      documents={historyDocuments}
      selectedDocId={selectedDocId}
      loading={!urlRestored || (docsApi.loading && !docsApi.data)}
      error={docsApi.error}
      onRetry={docsApi.reload}
      onSelect={selectDocument}
      onOpenLibrary={() => setLibraryOpen(true)}
      fillHeight={boxLayout === "wide"}
    />
  );
  const workbenchPanel = (
    <BoxWorkbench
      unprocessed={unprocessed}
      pending={pending}
      approvalLimit={overview?.company?.approval_limit}
      autoPostConfidence={overview?.company?.auto_post_confidence}
      isDemoWorkspace={isMockData() || overview?.company?.name === "CV Kopi Lereng Merbabu"}
      runResult={runResult}
      onIngested={handleIngested}
      onRunComplete={handleRunComplete}
      onShowResult={showResult}
      fillHeight={boxLayout === "wide"}
    />
  );
  const analysisPanel = (
    <BoxAnalysis
      selectedDoc={selectedDoc}
      docItems={docItems}
      itemsLoading={itemsApi.loading}
      itemsError={itemsApi.error}
      onRetryItems={itemsApi.reload}
      runResult={runResult}
      activeTab={analysisTab}
      onTabChange={setAnalysisTab}
      onOpenDocRows={() => {
        if (selectedDoc) setDocDrawerOpen(true);
      }}
      onOpenAllRows={() => setRowsOpen(true)}
      fillHeight={boxLayout === "wide"}
    />
  );

  return (
    <div>
      <PageHeader
        title="AI Box"
        description="Unggah dokumen otomatis, atau catat transaksi manual dengan daftar bukti pendukung."
        actions={
          <Link
            href="/review"
            className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[12px] font-medium text-muted transition-colors hover:text-forest focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
          >
            <Icon name="check-circle" className="h-3.5 w-3.5" />
            {pending > 0 ? `Tinjau ${pending} draf` : "Lihat persetujuan"}
          </Link>
        }
      />

      <div className="mb-4">
        <Segmented<"auto" | "manual">
          value={inputMode}
          onChange={setInputMode}
          options={[
            { value: "auto", label: "Unggah dokumen (Auto)" },
            { value: "manual", label: "Catat manual" },
          ]}
        />
      </div>

      {inputMode === "manual" ? <ManualEntryPanel company={overview?.company} /> : null}

      <div ref={workspaceRef} data-slot="box-workspace" className={cx(inputMode === "manual" && "hidden")}>
        {boxLayout === "compact" ? (
          <div data-slot="box-compact-tabs" className="mb-4 overflow-x-auto pb-0.5">
            <Segmented<CompactTab>
              value={compactTab}
              onChange={setCompactTab}
              options={[
                { value: "history", label: "Riwayat", count: documents.length },
                {
                  value: "workbench",
                  label: "Unggah",
                  ...(unprocessed > 0 ? { count: unprocessed } : {}),
                },
                {
                  value: "analysis",
                  label: "Hasil",
                  ...(runResult && runResult.pending_approval > 0 ? { count: runResult.pending_approval } : {}),
                },
              ]}
            />
          </div>
        ) : null}
        <div
          key="box-zones"
          data-layout={boxLayout}
          data-history-width={Math.round(effectiveHistoryWidth)}
          style={
            boxLayout === "wide"
              ? {
                  gridTemplateColumns: `${effectiveHistoryWidth}px minmax(0, 1fr) ${BOX_ANALYSIS_WIDTH}px`,
                  // Shared row height: at least from the workspace top down to
                  // 16px above the viewport bottom, growing if the workbench needs
                  // more. All three columns stretch to it so no card stops short.
                  minHeight: `calc(100dvh - ${(workspaceTop > 0 ? workspaceTop : 114) + 16}px)`,
                  // Offset main's md:pb-12 (48px) down to the 16px bottom gap.
                  marginBottom: -32,
                }
              : undefined
          }
          className={cx(
            boxLayout === "wide"
              ? // lg fallback stacks as one column until the layout effect measures
                // the container, avoiding horizontal overflow on small screens.
                "grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[280px_minmax(0,1fr)_340px]"
              : "flex flex-col gap-4",
          )}
        >
          <div
            id="box-history-zone"
            data-slot="zone-history"
            className={cx(
              "relative min-w-0",
              boxLayout === "wide" && "h-full",
              boxLayout === "compact" && compactTab !== "history" && "hidden",
            )}
          >
            {historyPanel}
            {boxLayout === "wide" ? (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Atur lebar panel Riwayat"
                aria-controls="box-history-zone"
                aria-valuemin={BOX_HISTORY_MIN_WIDTH}
                aria-valuemax={maxHistoryWidth}
                aria-valuenow={Math.round(effectiveHistoryWidth)}
                aria-valuetext={`${Math.round(effectiveHistoryWidth)} piksel`}
                tabIndex={0}
                data-slot="box-history-resizer"
                data-dragging={resizingHistory ? "true" : undefined}
                title="Seret untuk mengubah lebar Riwayat · klik dua kali untuk mengatur ulang"
                onPointerDown={handleHistoryPointerDown}
                onPointerMove={handleHistoryPointerMove}
                onPointerUp={endHistoryResize}
                onPointerCancel={endHistoryResize}
                onLostPointerCapture={endHistoryResize}
                onKeyDown={handleHistoryKeyDown}
                onDoubleClick={resetHistoryWidth}
                className={cx(
                  "group/handle absolute inset-y-0 -right-4 z-20 flex w-4 cursor-col-resize touch-none select-none items-center justify-center rounded-md focus-visible:outline-none",
                  resizingHistory && "bg-forest/[0.04]",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cx(
                    "pointer-events-none h-12 w-1 rounded-full transition-colors",
                    resizingHistory
                      ? "bg-forest"
                      : "bg-line-strong/65 group-hover/handle:bg-forest/55 group-focus-visible/handle:bg-forest group-focus-visible/handle:ring-2 group-focus-visible/handle:ring-forest/25 group-focus-visible/handle:ring-offset-2 group-focus-visible/handle:ring-offset-paper",
                  )}
                />
              </div>
            ) : null}
          </div>
          <div
            data-slot="zone-workbench"
            className={cx(
              "min-w-0",
              boxLayout === "wide" && "h-full",
              boxLayout === "compact" && compactTab !== "workbench" && "hidden",
            )}
          >
            {workbenchPanel}
          </div>
          <div
            data-slot="zone-analysis"
            className={cx(
              "min-w-0",
              boxLayout === "wide" && "h-full",
              boxLayout === "compact" && compactTab !== "analysis" && "hidden",
            )}
          >
            {analysisPanel}
          </div>
        </div>
      </div>

      {/* Full searchable document library — on-demand drawer */}
      <Drawer
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        subtitle={`${documents.length} dokumen di AI Box`}
        title="Semua dokumen"
        footer={
          <Button type="button" variant="secondary" onClick={() => setLibraryOpen(false)}>
            Tutup
          </Button>
        }
      >
        {docsApi.error ? (
          <ErrorBox message={docsApi.error} onRetry={docsApi.reload} />
        ) : !urlRestored || (docsApi.loading && !docsApi.data) ? (
          <div className="space-y-2.5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-[54px] rounded-lg" />
            ))}
          </div>
        ) : documents.length === 0 ? (
          <EmptyState
            className="border-0 bg-transparent py-8"
            title="Belum ada dokumen"
            description="Unggah file pertama Anda di panel Unggah."
          />
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <label htmlFor="doc-search" className="sr-only">
                Cari dokumen
              </label>
              <Icon
                name="search"
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
              />
              <Input
                ref={docSearchRef}
                id="doc-search"
                type="search"
                value={docQuery}
                onChange={(e) => changeDocQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && docQuery) {
                    e.preventDefault();
                    changeDocQuery("");
                  }
                }}
                placeholder="Cari nama, ID, atau jenis…"
                autoComplete="off"
                spellCheck={false}
                className="h-9 pl-8 pr-8 text-[12.5px] placeholder:text-[12px] [&::-webkit-search-cancel-button]:hidden"
              />
              {docQuery ? (
                <button
                  type="button"
                  aria-label="Hapus pencarian dokumen"
                  title="Hapus pencarian"
                  onClick={() => {
                    changeDocQuery("");
                    docSearchRef.current?.focus();
                  }}
                  className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-paper hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35"
                >
                  <Icon name="x" className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Select value={activeDocKind} onValueChange={changeDocKind}>
                <SelectTrigger size="sm" aria-label="Filter jenis dokumen" className="h-9 min-w-0 px-2.5 text-[12px]">
                  <SelectValue placeholder="Semua jenis" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua jenis</SelectItem>
                  {docKinds.map((k) => (
                    <SelectItem key={k.kind} value={k.kind}>
                      {k.label} ({k.count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={docSort} onValueChange={changeDocSort}>
                <SelectTrigger size="sm" aria-label="Urutkan dokumen" className="h-9 min-w-0 px-2.5 text-[12px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOC_SORTS.map((sort) => (
                    <SelectItem key={sort} value={sort}>
                      {DOC_SORT_LABELS[sort]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {docLibrary.total === 0 ? (
              <EmptyState
                className="border-0 bg-transparent py-8"
                icon="search"
                title="Tidak ada dokumen yang cocok"
                description="Ubah kata kunci atau hapus filter untuk melihat semua dokumen di AI Box."
                action={
                  <Button type="button" variant="secondary" size="sm" onClick={resetDocFilters}>
                    Hapus filter
                  </Button>
                }
              />
            ) : (
              <>
                <ul className="divide-y divide-line" aria-label="Daftar dokumen di AI Box">
                  {docLibrary.items.map((d) => (
                    <li key={d.id}>
                      <button
                        type="button"
                        onClick={() => selectDocumentFromLibrary(d.id)}
                        aria-label={`Buka dokumen ${d.filename}`}
                        className={cx(
                          "group flex w-full cursor-pointer items-center gap-3 rounded-md px-1 py-2.5 text-left transition-colors hover:bg-paper/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest/35",
                          selectedDocId === d.id && "bg-paper",
                        )}
                      >
                        <span
                          className={cx(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-md border",
                            docKindTone(d.kind) === "sky"
                              ? "border-sky-line bg-sky-soft text-sky-ink"
                              : docKindTone(d.kind) === "violet"
                                ? "border-violet-line bg-violet-soft text-violet-ink"
                                : docKindTone(d.kind) === "amber"
                                  ? "border-amber-line bg-amber-soft text-amber-ink"
                                  : "border-line bg-paper text-ink-soft",
                          )}
                        >
                          <Icon
                            name={d.kind === "bank_statement" ? "bank" : d.kind === "sales_invoice" ? "receipt" : "file-text"}
                            className="h-4 w-4"
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-mono text-[12px] font-medium text-ink" title={d.filename}>
                            {d.filename}
                          </span>
                          <span
                            className="mt-0.5 block truncate text-[11.5px] text-muted"
                            title={`${kindLabel(d.kind)} · ${d.item_count} baris · ${formatDateTime(d.uploaded_at)}`}
                          >
                            {kindLabel(d.kind)} · {d.item_count} baris · {formatDate(d.uploaded_at)}
                          </span>
                        </span>
                        <span className="hidden font-mono text-[10.5px] text-muted sm:inline">{d.id}</span>
                        <Icon
                          name="chevron-right"
                          className="h-4 w-4 shrink-0 text-muted/40 transition group-hover:text-forest"
                        />
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="border-t border-line pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                    <p aria-live="polite" data-slot="doc-range" className="text-[11.5px] leading-relaxed text-muted">
                      Menampilkan {docLibrary.start}–{docLibrary.end} dari {docLibrary.total} dokumen
                    </p>
                    {documents.length > DOC_PAGE_SIZES[0] ? (
                      <Select value={String(docPer)} onValueChange={changeDocPer}>
                        <SelectTrigger
                          size="sm"
                          aria-label="Dokumen per halaman"
                          className="h-8 w-[124px] shrink-0 px-2 text-[11.5px]"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {DOC_PAGE_SIZES.map((size) => (
                            <SelectItem key={size} value={String(size)}>
                              {size} per halaman
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : null}
                  </div>
                  <Pagination
                    page={docLibrary.page}
                    pageCount={docLibrary.pageCount}
                    onPageChange={setDocPage}
                    label="Paginasi dokumen"
                    className="mt-2.5"
                  />
                </div>
              </>
            )}
          </div>
        )}
      </Drawer>

      {/* Full Baris terbaca table with status filter + pagination — on-demand drawer */}
      <Drawer
        open={rowsOpen}
        onClose={() => setRowsOpen(false)}
        subtitle={`${items.length} baris terbaru`}
        title="Baris terbaca"
        widthClassName="sm:max-w-[760px]"
        footer={
          <Button type="button" variant="secondary" onClick={() => setRowsOpen(false)}>
            Tutup
          </Button>
        }
      >
        <p className="text-[12px] text-muted">
          Yang dibaca agen dari dokumen Anda — persis seperti aslinya, sebelum dijadikan jurnal.
        </p>
        {itemsApi.error ? (
          <div className="mt-4">
            <ErrorBox message={itemsApi.error} onRetry={itemsApi.reload} />
          </div>
        ) : itemsApi.loading && !itemsApi.data ? (
          <div className="mt-4 space-y-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-10 rounded-lg" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            className="mt-4 border-0 bg-transparent py-8"
            title="Belum ada baris"
            description="Baris akan muncul setelah dokumen masuk ke AI Box."
          />
        ) : (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <Select value={rowStatus} onValueChange={changeRowStatus}>
                <SelectTrigger
                  size="sm"
                  aria-label="Filter status baris"
                  className="h-9 w-full px-2.5 text-[12px] sm:w-[150px]"
                >
                  <SelectValue placeholder="Semua status" />
                </SelectTrigger>
                <SelectContent>
                  {ROW_STATUS_FILTERS.map((status) => (
                    <SelectItem key={status} value={status}>
                      {ROW_STATUS_LABELS[status]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={String(rowPer)} onValueChange={changeRowPer}>
                <SelectTrigger
                  size="sm"
                  aria-label="Baris per halaman"
                  className="h-9 w-full px-2.5 text-[12px] sm:w-[140px]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROW_PAGE_SIZES.map((size) => (
                    <SelectItem key={size} value={String(size)}>
                      {size} per halaman
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p data-slot="row-range" className="tnum col-span-2 text-[11.5px] text-muted sm:col-auto sm:ml-auto">
                {rowLibrary.total === 0
                  ? "0 baris"
                  : `Menampilkan ${rowLibrary.start}–${rowLibrary.end} dari ${rowLibrary.total} baris`}
              </p>
              <Badge tone="amber" dot>
                {unprocessed} belum diproses
              </Badge>
              <Badge tone="neutral">
                {hasRowFilter ? `${rowLibrary.total} dari ${items.length} baris` : `${items.length} baris`}
              </Badge>
            </div>
            {rowLibrary.rows.length === 0 ? (
              <EmptyState
                className="mt-4 border-0 bg-transparent py-8"
                title="Tidak ada baris untuk filter ini"
                description="Pilih status lain untuk melihat baris yang sudah ada."
              />
            ) : (
              <div className="mt-3 overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-[640px] text-left text-[12.5px]">
                  <thead className="bg-paper">
                    <tr className="border-b border-line">
                      <th className="px-3.5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Tanggal</th>
                      <th className="px-3.5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Keterangan</th>
                      <th className="px-3.5 py-2.5 text-right font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Nominal</th>
                      <th className="px-3.5 py-2.5 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-muted">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/80">
                    {rowLibrary.rows.map((it) => (
                      <tr key={it.id} className="align-top transition-colors hover:bg-paper/60">
                        <td className="whitespace-nowrap px-3.5 py-3 text-[11.5px] text-muted">{formatDate(it.date)}</td>
                        <td className="max-w-[280px] px-3.5 py-3">
                          <p className="truncate font-medium text-ink" title={it.description}>
                            {it.description}
                          </p>
                          <p className="mt-0.5 truncate font-mono text-[10.5px] text-muted">
                            {it.filename ?? "—"} {it.reference ? `· ${it.reference}` : ""}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 text-right">
                          <p className={cx("tnum font-medium", it.direction === "in" ? "text-forest" : "text-ink")}>
                            {it.direction === "in" ? "+" : "−"}
                            {formatIDR(it.amount)}
                          </p>
                          {it.tax_amount ? (
                            <p className="tnum mt-0.5 text-[10.5px] text-muted">PPN {formatIDR(it.tax_amount)}</p>
                          ) : null}
                        </td>
                        <td className="px-3.5 py-3">
                          {!it.processed ? (
                            <Badge tone="amber" dot>
                              Belum diproses
                            </Badge>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                tone={
                                  it.match_status === "matched"
                                    ? "mint"
                                    : it.match_status === "standalone"
                                      ? "sky"
                                      : "neutral"
                                }
                              >
                                {it.match_status === "matched"
                                  ? "Cocok"
                                  : it.match_status === "standalone"
                                    ? "Dokumen"
                                    : "Bank"}
                              </Badge>
                              {it.journal_id ? (
                                <Link
                                  href="/review"
                                  className="font-mono text-[11px] font-medium text-forest hover:underline"
                                >
                                  {it.journal_id}
                                </Link>
                              ) : null}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination
              page={rowLibrary.page}
              pageCount={rowLibrary.pageCount}
              onPageChange={setRowPage}
              label="Paginasi baris terbaca"
              className="mt-2.5"
            />
          </>
        )}
      </Drawer>

      {/* Selected document detail with raw source text — opened from the analysis preview */}
      <Drawer
        open={docDrawerOpen && selectedDoc !== null}
        onClose={() => setDocDrawerOpen(false)}
        subtitle={selectedDoc ? `${selectedDoc.id} · ${kindLabel(selectedDoc.kind)}` : undefined}
        title={selectedDoc?.filename ?? ""}
        footer={
          <Button type="button" variant="secondary" onClick={() => setDocDrawerOpen(false)}>
            Tutup
          </Button>
        }
      >
        {selectedDoc ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={docKindTone(selectedDoc.kind)}>{kindLabel(selectedDoc.kind)}</Badge>
              <Badge tone="neutral">{selectedDoc.item_count} baris</Badge>
              <Badge tone="neutral" icon="clock">
                {formatDateTime(selectedDoc.uploaded_at)}
              </Badge>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <Kicker>Baris yang dibaca</Kicker>
                <span className="text-[11.5px] text-muted">{docItems.length} baris</span>
              </div>
              {docItems.length === 0 ? (
                <p className="rounded-lg border border-dashed border-line-strong bg-paper/40 px-4 py-4 text-[12.5px] text-muted">
                  Rincian baris tidak tersedia — tampilan ini hanya memuat 200 baris terbaru.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {docItems.map((it) => (
                    <li key={it.id} className="rounded-lg border border-line bg-paper/40 p-3.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                        <span className="text-[11.5px] text-muted">{formatDate(it.date)}</span>
                        <span className="text-[11.5px] text-muted/60">·</span>
                        {!it.processed ? (
                          <Badge tone="amber" dot>
                            Belum diproses
                          </Badge>
                        ) : it.journal_id ? (
                          <Link
                            href="/review"
                            onClick={() => setDocDrawerOpen(false)}
                            className="font-mono text-[11px] font-semibold text-forest hover:underline"
                          >
                            {it.journal_id}
                          </Link>
                        ) : null}
                        <span
                          className={cx(
                            "tnum ml-auto text-[13px] font-semibold",
                            it.direction === "in" ? "text-forest" : "text-ink",
                          )}
                        >
                          {it.direction === "in" ? "+" : "−"}
                          {formatIDR(it.amount)}
                        </span>
                      </div>
                      <p className="mt-2 text-[13px] font-medium text-ink">{it.description}</p>
                      {it.tax_amount ? (
                        <p className="tnum mt-0.5 text-[11.5px] text-amber-ink">
                          PPN tercantum {formatIDR(it.tax_amount)}
                        </p>
                      ) : null}
                      <pre className="mt-2 max-h-44 overflow-auto whitespace-pre-wrap break-words rounded-md border border-line bg-card px-3 py-2.5 font-mono text-[11px] leading-relaxed text-ink-soft">
                        {it.raw}
                      </pre>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {docItems.some((it) => !it.processed) ? (
              <p className="rounded-lg border border-amber-line bg-amber-soft px-4 py-3 text-[12.5px] leading-relaxed text-amber-ink">
                Masih ada baris yang belum diproses. Jalankan agen di halaman AI Box untuk menyusun draf jurnalnya.
              </p>
            ) : null}
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
