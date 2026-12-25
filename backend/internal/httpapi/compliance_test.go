package httpapi

import (
	"net/http"
	"strings"
	"testing"
)

func TestComplianceHTTPFlow(t *testing.T) {
	srv, _ := newTestServer(t)

	// Blank database starts unconfirmed under SAK_EMKM (no demo leaks).
	stBlank, blankOv := doJSON(t, srv, http.MethodGet, "/api/compliance/overview", nil)
	if stBlank != http.StatusOK || blankOv["framework"] != "SAK_EMKM" {
		t.Fatalf("blank overview = %d %+v", stBlank, blankOv)
	}
	if stSeed, _ := doJSON(t, srv, http.MethodPost, "/api/demo/seed", nil); stSeed != http.StatusCreated {
		t.Fatalf("seed demo status = %d", stSeed)
	}

	status, ov := doJSON(t, srv, http.MethodGet, "/api/compliance/overview", nil)
	if status != http.StatusOK {
		t.Fatalf("overview status = %d", status)
	}
	if ov["framework"] != "SAK_EP" {
		t.Fatalf("overview framework = %v", ov["framework"])
	}
	statusMap, _ := ov["status"].(map[string]any)
	if statusMap == nil || statusMap["blockers"].(float64) != 2 {
		t.Fatalf("overview status = %+v", ov["status"])
	}

	for _, path := range []string{
		"/api/compliance/statements", "/api/compliance/tax", "/api/compliance/disclosures",
		"/api/compliance/policies", "/api/compliance/mapping", "/api/compliance/transition",
	} {
		st, body := doJSON(t, srv, http.MethodGet, path, nil)
		if st != http.StatusOK || len(body) == 0 {
			t.Fatalf("GET %s = %d %v", path, st, body)
		}
	}

	// Empty-body draft action must not fail JSON decoding.
	st, drafted := doJSON(t, srv, http.MethodPost, "/api/compliance/disclosures/pihak-berelasi/draft", nil)
	if st != http.StatusOK || drafted["status"] != "ai_draft" {
		t.Fatalf("draft = %d %+v", st, drafted)
	}
	st, _ = doJSON(t, srv, http.MethodPost, "/api/compliance/period/close", nil)
	if st != http.StatusConflict {
		t.Fatalf("close with blockers status = %d, want 409", st)
	}
	st, _ = doJSON(t, srv, http.MethodPatch, "/api/compliance/profile", map[string]any{"framework": "NOPE"})
	if st != http.StatusBadRequest {
		t.Fatalf("invalid framework status = %d, want 400", st)
	}
	st, _ = doJSON(t, srv, http.MethodPost, "/api/compliance/disclosures/missing/draft", nil)
	if st != http.StatusNotFound {
		t.Fatalf("missing disclosure status = %d, want 404", st)
	}
	st, _ = doJSON(t, srv, http.MethodPost, "/api/compliance/policies/inventory", map[string]any{"value": "nope"})
	if st != http.StatusBadRequest {
		t.Fatalf("unknown policy option status = %d, want 400", st)
	}
	st, _ = doJSON(t, srv, http.MethodPost, "/api/compliance/ask", map[string]any{"question": "   "})
	if st != http.StatusBadRequest {
		t.Fatalf("empty ask status = %d, want 400", st)
	}

	st, updated := doJSON(t, srv, http.MethodPatch, "/api/compliance/profile", map[string]any{
		"framework": "SAK_EMKM", "purpose": "internal", "preparer": "Rina", "approver": "Budi",
	})
	if st != http.StatusOK || updated["framework"] != "SAK_EMKM" || updated["preparer"] != "Rina" {
		t.Fatalf("profile patch = %d %+v", st, updated)
	}
	st, policy := doJSON(t, srv, http.MethodPost, "/api/compliance/policies/inventory", map[string]any{"value": "fifo"})
	if st != http.StatusOK || policy["value"] != "fifo" {
		t.Fatalf("policy update = %d %+v", st, policy)
	}

	st, confirm := doJSON(t, srv, http.MethodPost, "/api/compliance/disclosures/pihak-berelasi/confirm", map[string]any{
		"text": "Tidak ada transaksi pihak berelasi yang signifikan pada periode ini.",
	})
	if st != http.StatusOK || confirm["status"] != "confirmed" {
		t.Fatalf("confirm = %d %+v", st, confirm)
	}
	st, _ = doJSON(t, srv, http.MethodPost, "/api/compliance/disclosures/kebijakan-akuntansi/not-applicable", map[string]any{"reason": "x"})
	if st != http.StatusBadRequest {
		t.Fatalf("short not-applicable reason status = %d, want 400", st)
	}
	st, _ = doJSON(t, srv, http.MethodPost, "/api/compliance/transition/step", map[string]any{"id": "profil-standar", "done": true})
	if st != http.StatusConflict {
		t.Fatalf("out-of-order transition status = %d, want 409", st)
	}
	st, step := doJSON(t, srv, http.MethodPost, "/api/compliance/transition/step", map[string]any{"id": "kebijakan-akuntansi", "done": true})
	if st != http.StatusOK {
		t.Fatalf("transition step status = %d %+v", st, step)
	}
	st, askRes := doJSON(t, srv, http.MethodPost, "/api/compliance/ask", map[string]any{"question": "Berapa saldo kas?"})
	if st != http.StatusOK {
		t.Fatalf("compliance ask status = %d", st)
	}
	if ans, _ := askRes["answer"].(string); !strings.Contains(ans, "Rp0") && !strings.Contains(askRes["disclaimer"].(string), "Bukan nasihat") {
		t.Fatalf("unexpected answer: %+v", askRes)
	}

	// Untouched apply route still answers with context/guard fields.
	st, ans := doJSON(t, srv, http.MethodPost, "/api/ask", map[string]any{
		"question": "Tolong posting jurnal", "context": map[string]any{"route": "/box"},
	})
	if st != http.StatusOK || ans["intent"] != "guard_action" || ans["scope_label"] == nil {
		t.Fatalf("ask guard = %d %+v", st, ans)
	}
	if actions, _ := ans["actions"].([]any); len(actions) == 0 {
		t.Fatalf("ask guard actions missing: %+v", ans)
	}
}
