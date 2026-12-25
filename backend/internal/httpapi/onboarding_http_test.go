package httpapi

import (
	"net/http"
	"testing"
)

func TestMasterDataAndPeriodLifecycleHTTP(t *testing.T) {
	srv, _ := newTestServer(t)

	st, comp := doJSON(t, srv, http.MethodPatch, "/api/company", map[string]any{
		"name": "PT Cerah Nusantara", "pkp": true, "approval_limit": 0,
	})
	if st != http.StatusOK || comp["name"] != "PT Cerah Nusantara" || comp["pkp"] != true {
		t.Fatalf("PATCH /api/company = %d %+v", st, comp)
	}

	st, cash := doJSON(t, srv, http.MethodPost, "/api/cash-accounts", map[string]any{
		"name": "Bank Mandiri", "kind": "bank", "last4": "8899", "opening_balance": 12000000,
	})
	if st != http.StatusCreated || cash["account_code"] != "1-1100" {
		t.Fatalf("POST /api/cash-accounts = %d %+v", st, cash)
	}
	st, list := doJSON(t, srv, http.MethodGet, "/api/cash-accounts", nil)
	if st != http.StatusOK || len(list["accounts"].([]any)) != 1 {
		t.Fatalf("GET /api/cash-accounts = %d %+v", st, list)
	}
	id := int(cash["id"].(float64))
	st, upd := doJSON(t, srv, http.MethodPatch, "/api/cash-accounts/"+itoa(id), map[string]any{"active": false})
	if st != http.StatusOK || upd["active"] != false {
		t.Fatalf("PATCH /api/cash-accounts/{id} = %d %+v", st, upd)
	}

	st, acc := doJSON(t, srv, http.MethodPost, "/api/accounts", map[string]any{
		"code": "6-9400", "name": "Langganan Cloud", "type": "expense",
	})
	if st != http.StatusCreated || acc["code"] != "6-9400" {
		t.Fatalf("POST /api/accounts = %d %+v", st, acc)
	}

	st, j := doJSON(t, srv, http.MethodPost, "/api/journals", map[string]any{
		"date": "2026-12-01", "description": "Biaya server awal",
		"lines": []map[string]any{
			{"account_code": "6-9400", "debit": 250000, "credit": 0},
			{"account_code": "1-1100", "debit": 0, "credit": 250000},
		},
	})
	if st != http.StatusCreated || j["status"] != "posted" {
		t.Fatalf("POST /api/journals = %d %+v", st, j)
	}

	// Close period via confirming all disclosures, then test reopen + rollover.
	st, disc := doJSON(t, srv, http.MethodGet, "/api/compliance/disclosures", nil)
	if st != http.StatusOK {
		t.Fatalf("disclosures status = %d", st)
	}
	for _, raw := range disc["disclosures"].([]any) {
		d := raw.(map[string]any)
		st, _ = doJSON(t, srv, http.MethodPost, "/api/compliance/disclosures/"+d["id"].(string)+"/confirm", map[string]any{
			"text": "Catatan sudah ditinjau dan disetujui oleh penanggung jawab.",
		})
		if st != http.StatusOK {
			t.Fatalf("confirm %s = %d", d["id"], st)
		}
	}
	if st, _ = doJSON(t, srv, http.MethodPost, "/api/compliance/period/close", nil); st != http.StatusOK {
		t.Fatalf("close period = %d", st)
	}
	if st, _ = doJSON(t, srv, http.MethodPost, "/api/journals", map[string]any{
		"date": "2026-12-02", "description": "Blocked",
		"lines": []map[string]any{
			{"account_code": "6-9400", "debit": 1000, "credit": 0},
			{"account_code": "1-1100", "debit": 0, "credit": 1000},
		},
	}); st != http.StatusConflict {
		t.Fatalf("expected 409 posting into closed period, got %d", st)
	}
	if st, _ = doJSON(t, srv, http.MethodPost, "/api/compliance/period/reopen", map[string]any{"reason": "Koreksi transaksi"}); st != http.StatusOK {
		t.Fatalf("reopen = %d", st)
	}
	if st, _ = doJSON(t, srv, http.MethodPost, "/api/compliance/period/close", nil); st != http.StatusOK {
		t.Fatalf("re-close = %d", st)
	}
	st, next := doJSON(t, srv, http.MethodPost, "/api/compliance/period/rollover", nil)
	if st != http.StatusOK || next["period"].(map[string]any)["status"] != "open" {
		t.Fatalf("rollover = %d %+v", st, next)
	}
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var buf [20]byte
	i := len(buf)
	for n > 0 {
		i--
		buf[i] = byte('0' + n%10)
		n /= 10
	}
	return string(buf[i:])
}
