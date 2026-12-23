package agent

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"kenshi/internal/ledger"
)

func TestNewLLMDisabledWithoutKey(t *testing.T) {
	if NewLLM("https://api.example.com/v1", "", "model") != nil {
		t.Fatal("empty key must disable the LLM")
	}
	if NewLLM("", "key", "model") != nil {
		t.Fatal("empty base URL must disable the LLM")
	}
	if l := NewLLM("https://api.example.com/v1", "key", ""); l == nil || l.Model == "" {
		t.Fatal("default model should be set")
	}
}

func TestLLMClassifyValidatesResponse(t *testing.T) {
	var gotAuth, gotPath string
	var gotBody map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotPath = r.URL.Path
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &gotBody)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"choices": []map[string]any{
				{"message": map[string]any{"content": "```json\n{\"account_code\":\"6-9000\",\"confidence\":0.71,\"reasoning\":\"Transfer ke individu tanpa keterangan.\"}\n```"}},
			},
		})
	}))
	defer srv.Close()

	l := NewLLM(srv.URL+"/", "secret", "test-model")
	if !l.Configured() {
		t.Fatal("expected configured")
	}
	sugg, err := l.Classify(context.Background(), "out", "TRANSFER KE ANDI 0921", ledger.Accounts())
	if err != nil {
		t.Fatalf("Classify error: %v", err)
	}
	if gotAuth != "Bearer secret" || gotPath != "/chat/completions" {
		t.Fatalf("request wrong: auth=%q path=%q", gotAuth, gotPath)
	}
	if gotBody["model"] != "test-model" {
		t.Fatalf("model not sent: %v", gotBody["model"])
	}
	if sugg.AccountCode != "6-9000" || sugg.Source != "llm" || sugg.Confidence < 0.7 || sugg.Reasoning == "" {
		t.Fatalf("unexpected suggestion: %+v", sugg)
	}
}

func TestLLMClassifyRejectsWrongDirectionAccount(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"{\"account_code\":\"4-1000\",\"confidence\":0.99,\"reasoning\":\"salah\"}"}}]}`))
	}))
	defer srv.Close()
	l := NewLLM(srv.URL, "k", "m")
	if _, err := l.Classify(context.Background(), "out", "TRANSFER KE ANDI", ledger.Accounts()); err == nil {
		t.Fatal("revenue account for an outgoing transfer must be rejected")
	}
}

func TestLLMClassifyHandlesErrorsAndGarbage(t *testing.T) {
	cases := map[string]struct {
		status int
		body   string
	}{
		"server error":  {500, `{"error":{"message":"boom"}}`},
		"garbage":       {200, `{"choices":[{"message":{"content":"bukan json"}}]}`},
		"empty choices": {200, `{"choices":[]}`},
		"unknown acct":  {200, `{"choices":[{"message":{"content":"{\"account_code\":\"9-9999\",\"confidence\":0.9}"}}]}`},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer srv.Close()
			l := NewLLM(srv.URL, "k", "m")
			if _, err := l.Classify(context.Background(), "out", "TRANSFER KE ANDI", ledger.Accounts()); err == nil {
				t.Fatalf("%s: expected error", name)
			} else if !strings.Contains(err.Error(), "") {
				t.Fatalf("unexpected error text: %v", err)
			}
		})
	}
}
