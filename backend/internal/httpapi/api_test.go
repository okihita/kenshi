package httpapi

import (
	"bytes"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"kenshi/internal/app"
)

func newTestServer(t *testing.T) (*httptest.Server, *app.App) {
	t.Helper()
	a, err := app.Open(filepath.Join(t.TempDir(), "api-test.db"))
	if err != nil {
		t.Fatalf("open app: %v", err)
	}
	srv := httptest.NewServer(New(a))
	t.Cleanup(func() {
		srv.Close()
		a.Close()
	})
	return srv, a
}

func doJSON(t *testing.T, srv *httptest.Server, method, path string, body any) (int, map[string]any) {
	t.Helper()
	var buf io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal: %v", err)
		}
		buf = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, srv.URL+path, buf)
	if err != nil {
		t.Fatalf("request: %v", err)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("%s %s: %v", method, path, err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	out := map[string]any{}
	_ = json.Unmarshal(raw, &out)
	return resp.StatusCode, out
}

func doMultipart(t *testing.T, srv *httptest.Server, path, filename, content string) (int, map[string]any) {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, err := mw.CreateFormFile("file", filename)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = io.WriteString(fw, content)
	_ = mw.Close()
	req, _ := http.NewRequest(http.MethodPost, srv.URL+path, &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("multipart: %v", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	out := map[string]any{}
	_ = json.Unmarshal(raw, &out)
	return resp.StatusCode, out
}

func TestHealthAndEmptyOverview(t *testing.T) {
	srv, _ := newTestServer(t)
	status, body := doJSON(t, srv, http.MethodGet, "/api/health", nil)
	if status != 200 || body["status"] != "ok" {
		t.Fatalf("health: %d %v", status, body)
	}
	status, ov := doJSON(t, srv, http.MethodGet, "/api/overview", nil)
	if status != 200 {
		t.Fatalf("overview: %d %v", status, ov)
	}
	if _, ok := ov["months"].([]any); !ok {
		t.Fatalf("months should be an array, got %T", ov["months"])
	}
	if ov["pending_count"].(float64) != 0 {
		t.Fatalf("empty overview should have 0 pending, got %v", ov["pending_count"])
	}
}

func TestSeedRouteOnce(t *testing.T) {
	srv, _ := newTestServer(t)
	status, seed := doJSON(t, srv, http.MethodPost, "/api/demo/seed", nil)
	if status != http.StatusCreated {
		t.Fatalf("seed: %d %v", status, seed)
	}
	if seed["documents"].(float64) != 9 || seed["pending"].(float64) != 3 {
		t.Fatalf("seed summary unexpected: %v", seed)
	}
	status, second := doJSON(t, srv, http.MethodPost, "/api/demo/seed", nil)
	if status != http.StatusConflict {
		t.Fatalf("second seed: %d %v", status, second)
	}
	if !strings.Contains(second["error"].(string), "sudah berisi data") {
		t.Fatalf("second seed error: %v", second)
	}
	status, ov := doJSON(t, srv, http.MethodGet, "/api/overview", nil)
	if status != 200 || ov["journals"].(float64) != 31 || ov["pending_count"].(float64) != 3 {
		t.Fatalf("overview after seed: %v", ov)
	}
}

func TestHTTPIngestRunReviewFlow(t *testing.T) {
	srv, _ := newTestServer(t)

	// Settings.
	status, comp := doJSON(t, srv, http.MethodPatch, "/api/company", map[string]any{"approval_limit": 1_000_000, "auto_post_confidence": 0.9})
	if status != 200 || comp["approval_limit"].(float64) != 1_000_000 {
		t.Fatalf("patch company: %d %v", status, comp)
	}
	status, bad := doJSON(t, srv, http.MethodPatch, "/api/company", map[string]any{"approval_limit": -1})
	if status != http.StatusBadRequest || !strings.Contains(bad["error"].(string), "tidak boleh negatif") {
		t.Fatalf("invalid patch: %d %v", status, bad)
	}

	// Ingest bank statement as JSON, invoice as multipart upload.
	csv := "Tanggal,Keterangan,Mutasi\n2026-10-02,SETTLEMENT GOFOOD,5000000\n2026-10-08,TRANSFER KE UD BIJI KOPI GAYO 1127,-9360000\n"
	status, bank := doJSON(t, srv, http.MethodPost, "/api/documents", map[string]any{"filename": "bank.csv", "content": csv})
	if status != http.StatusCreated {
		t.Fatalf("ingest bank: %d %v", status, bank)
	}
	invoice := "vendor: UD Biji Kopi Gayo\ninvoice_no: INV-BBG-1127\ndate: 2026-10-07\ntotal: 9.360.000\ndescription: Pembelian biji kopi Arabika Gayo 60 kg\n"
	status, doc := doMultipart(t, srv, "/api/documents", "invoice.txt", invoice)
	if status != http.StatusCreated || doc["document"].(map[string]any)["kind"] != "invoice" {
		t.Fatalf("ingest invoice multipart: %d %v", status, doc)
	}

	// Unreadable document → 400.
	status, badDoc := doJSON(t, srv, http.MethodPost, "/api/documents", map[string]any{"filename": "x.txt", "content": "halo"})
	if status != http.StatusBadRequest || !strings.Contains(badDoc["error"].(string), "tidak berisi data") {
		t.Fatalf("bad doc: %d %v", status, badDoc)
	}

	// Run the agent.
	status, run := doJSON(t, srv, http.MethodPost, "/api/agent/run", nil)
	if status != 200 || run["drafts_created"].(float64) != 2 || run["matched"].(float64) != 1 || run["pending_approval"].(float64) != 2 {
		t.Fatalf("run: %d %v", status, run)
	}
	ids := run["journal_ids"].([]any)
	id := ids[0].(string)

	// List & get.
	status, list := doJSON(t, srv, http.MethodGet, "/api/journals?status=draft", nil)
	if status != 200 || list["count"].(float64) != 2 {
		t.Fatalf("draft list: %d %v", status, list)
	}
	status, j := doJSON(t, srv, http.MethodGet, "/api/journals/"+id, nil)
	if status != 200 || j["status"] != "draft" {
		t.Fatalf("get journal: %d %v", status, j)
	}
	status, missing := doJSON(t, srv, http.MethodGet, "/api/journals/JR-9999", nil)
	if status != http.StatusNotFound {
		t.Fatalf("missing journal: %d %v", status, missing)
	}

	// Approve → posted; approve again → 409.
	status, approved := doJSON(t, srv, http.MethodPost, "/api/journals/"+id+"/approve", nil)
	if status != 200 || approved["status"] != "posted" || approved["can_reverse"] != true {
		t.Fatalf("approve: %d %v", status, approved)
	}
	status, _ = doJSON(t, srv, http.MethodPost, "/api/journals/"+id+"/approve", nil)
	if status != http.StatusConflict {
		t.Fatalf("re-approve should be 409, got %d", status)
	}
	// Reverse → reversed with reversal journal id; reverse again → 409.
	status, reversed := doJSON(t, srv, http.MethodPost, "/api/journals/"+id+"/reverse", nil)
	if status != 200 || reversed["status"] != "reversed" || reversed["reversed_by"] == "" {
		t.Fatalf("reverse: %d %v", status, reversed)
	}
	status, _ = doJSON(t, srv, http.MethodPost, "/api/journals/"+id+"/reverse", nil)
	if status != http.StatusConflict {
		t.Fatalf("re-reverse should be 409, got %d", status)
	}

	// Reject the remaining draft; then reject again → 409.
	other := ids[1].(string)
	status, rejected := doJSON(t, srv, http.MethodPost, "/api/journals/"+other+"/reject", map[string]any{"reason": "tidak sesuai"})
	if status != 200 || rejected["status"] != "rejected" || rejected["reject_reason"] != "tidak sesuai" {
		t.Fatalf("reject: %d %v", status, rejected)
	}
	status, _ = doJSON(t, srv, http.MethodPost, "/api/journals/"+other+"/reject", nil)
	if status != http.StatusConflict {
		t.Fatalf("re-reject should be 409, got %d", status)
	}

	// Reports, ledger, audit, ask, accounts, documents, items.
	status, tb := doJSON(t, srv, http.MethodGet, "/api/reports/trial-balance", nil)
	if status != 200 || tb["balanced"] != true {
		t.Fatalf("trial balance: %d %v", status, tb)
	}
	status, inc := doJSON(t, srv, http.MethodGet, "/api/reports/income-statement", nil)
	if status != 200 || len(inc["months"].([]any)) != 1 {
		t.Fatalf("income statement: %d %v", status, inc)
	}
	status, led := doJSON(t, srv, http.MethodGet, "/api/ledger", nil)
	if status != 200 || len(led["lines"].([]any)) != 4 { // 2 original + 2 reversal
		t.Fatalf("ledger: %d %v", status, led)
	}
	status, aud := doJSON(t, srv, http.MethodGet, "/api/audit?limit=50", nil)
	if status != 200 || len(aud["events"].([]any)) == 0 {
		t.Fatalf("audit: %d %v", status, aud)
	}
	status, ans := doJSON(t, srv, http.MethodPost, "/api/ask", map[string]any{"question": "Ringkas kondisi bisnis"})
	if status != 200 || ans["intent"] != "summary" || ans["answer"] == "" {
		t.Fatalf("ask: %d %v", status, ans)
	}
	status, _ = doJSON(t, srv, http.MethodPost, "/api/ask", map[string]any{"question": " "})
	if status != http.StatusBadRequest {
		t.Fatalf("blank question should be 400, got %d", status)
	}
	status, accs := doJSON(t, srv, http.MethodGet, "/api/accounts", nil)
	if status != 200 || len(accs["accounts"].([]any)) < 10 {
		t.Fatalf("accounts: %d %v", status, accs)
	}
	status, docs := doJSON(t, srv, http.MethodGet, "/api/documents", nil)
	if status != 200 || len(docs["documents"].([]any)) != 2 {
		t.Fatalf("documents: %d %v", status, docs)
	}
	status, items := doJSON(t, srv, http.MethodGet, "/api/source-items", nil)
	if status != 200 || len(items["items"].([]any)) != 3 {
		t.Fatalf("source items: %d %v", status, items)
	}
}

func TestTaxReportRoute(t *testing.T) {
	srv, _ := newTestServer(t)
	status, rep := doJSON(t, srv, http.MethodGet, "/api/reports/tax", nil)
	if status != 200 || rep["output_vat"].(float64) != 0 || rep["input_vat"].(float64) != 0 {
		t.Fatalf("empty tax report: %d %v", status, rep)
	}
	// A sales invoice that states PPN: 11.100.000 total incl. 1.100.000 PPN.
	inv := "customer: PT Kopi Kantor\ninvoice_no: INV-KK-1299\ntanggal: 2026-12-01\ntotal: 11.100.000\nppn: Rp 1.100.000\ndeskripsi: Paket kopi Desember\n"
	status, doc := doJSON(t, srv, http.MethodPost, "/api/documents", map[string]any{"filename": "faktur-ppn.txt", "content": inv})
	if status != http.StatusCreated {
		t.Fatalf("ingest: %d %v", status, doc)
	}
	if items := doc["items"].([]any); items[0].(map[string]any)["tax_amount"].(float64) != 1_100_000 {
		t.Fatalf("tax_amount not echoed: %v", items[0])
	}
	// The draft does not count until a human approves it.
	status, run := doJSON(t, srv, http.MethodPost, "/api/agent/run", nil)
	if status != 200 {
		t.Fatalf("run: %d %v", status, run)
	}
	status, rep = doJSON(t, srv, http.MethodGet, "/api/reports/tax", nil)
	if status != 200 || rep["output_vat"].(float64) != 0 {
		t.Fatalf("draft must not be in the tax report: %d %v", status, rep)
	}
	id := run["journal_ids"].([]any)[0].(string)
	status, j := doJSON(t, srv, http.MethodPost, "/api/journals/"+id+"/approve", nil)
	if status != 200 || len(j["lines"].([]any)) != 3 {
		t.Fatalf("approve 3-line PPN journal: %d %v", status, j)
	}
	status, rep = doJSON(t, srv, http.MethodGet, "/api/reports/tax", nil)
	if status != 200 || rep["output_vat"].(float64) != 1_100_000 || rep["payable"].(float64) != 1_100_000 {
		t.Fatalf("tax report after approve: %d %v", status, rep)
	}
	if srcs, _ := rep["output_sources"].([]any); len(srcs) != 1 || srcs[0].(map[string]any)["journal_id"] != id {
		t.Fatalf("tax report sources: %v", rep["output_sources"])
	}
	status, ans := doJSON(t, srv, http.MethodPost, "/api/ask", map[string]any{"question": "Berapa pajak bulan ini?"})
	if status != 200 || !strings.Contains(ans["answer"].(string), "PPN Keluaran Rp1.100.000") {
		t.Fatalf("ask tax: %d %v", status, ans)
	}
}

func TestSeedOverviewDetails(t *testing.T) {
	srv, _ := newTestServer(t)
	status, _ := doJSON(t, srv, http.MethodPost, "/api/demo/seed", nil)
	if status != http.StatusCreated {
		t.Fatalf("seed status %d", status)
	}
	status, ov := doJSON(t, srv, http.MethodGet, "/api/overview", nil)
	if status != 200 {
		t.Fatalf("overview: %d", status)
	}
	metrics := ov["metrics"].(map[string]any)
	if metrics["revenue_latest"].(float64) != 88_000_000 || metrics["gross_margin_latest"].(float64) != 0.808 {
		t.Fatalf("metrics: %v", metrics)
	}
	pending, _ := ov["pending"].([]any)
	if len(pending) != 3 {
		t.Fatalf("pending in overview: %d", len(pending))
	}
	status, ans := doJSON(t, srv, http.MethodPost, "/api/ask", map[string]any{"question": "Kenapa margin November turun?"})
	if status != 200 || !strings.Contains(ans["answer"].(string), "80,8%") {
		t.Fatalf("margin answer: %d %v", status, ans)
	}
}
