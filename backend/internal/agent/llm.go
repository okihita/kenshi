package agent

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"kenshi/internal/ledger"
)

// LLM is a minimal OpenAI-compatible chat-completions client. Kenshi uses it
// only to suggest a category when the deterministic rules have low confidence;
// every suggestion is validated against the chart of accounts and either
// accepted with its confidence or ignored.
type LLM struct {
	BaseURL string
	APIKey  string
	Model   string
	Client  *http.Client
}

// NewLLM returns nil when no API key/base URL is configured, which disables
// the LLM path entirely (the demo stays fully functional on rules alone).
func NewLLM(baseURL, apiKey, model string) *LLM {
	baseURL = strings.TrimRight(strings.TrimSpace(baseURL), "/")
	apiKey = strings.TrimSpace(apiKey)
	if apiKey == "" || baseURL == "" {
		return nil
	}
	if strings.TrimSpace(model) == "" {
		model = "gpt-4o-mini"
	}
	return &LLM{
		BaseURL: baseURL,
		APIKey:  apiKey,
		Model:   model,
		Client:  &http.Client{Timeout: 20 * time.Second},
	}
}

// Configured reports whether the client has everything it needs to call out.
func (l *LLM) Configured() bool {
	return l != nil && l.BaseURL != "" && l.APIKey != ""
}

type chatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type chatRequest struct {
	Model          string            `json:"model"`
	Messages       []chatMessage     `json:"messages"`
	Temperature    float64           `json:"temperature"`
	ResponseFormat map[string]string `json:"response_format,omitempty"`
}

type chatResponse struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	} `json:"choices"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

// Classify asks the model to pick one account code from accounts for the
// transaction text. The result is validated: unknown codes, wrong-direction
// accounts and unparseable replies are errors (the caller keeps the rule
// suggestion as fallback).
func (l *LLM) Classify(ctx context.Context, direction, text string, accounts []ledger.Account) (Suggestion, error) {
	if !l.Configured() {
		return Suggestion{}, errors.New("llm belum dikonfigurasi")
	}
	var b strings.Builder
	for _, a := range accounts {
		fmt.Fprintf(&b, "- %s | %s | %s\n", a.Code, a.Name, a.Type)
	}
	system := "Kamu adalah agen akuntansi untuk UMKM Indonesia. " +
		"Pilih tepat satu kode akun dari daftar berikut untuk transaksi yang diberikan.\n" +
		"Daftar akun (kode | nama | tipe):\n" + b.String() +
		"Aturan: untuk uang keluar (out) pilih akun bertipe expense atau asset; " +
		"untuk uang masuk (in) pilih akun bertipe revenue atau liability. " +
		"Jawab HANYA dengan JSON valid tanpa teks lain: " +
		`{"account_code":"<kode>","confidence":<0..1>,"reasoning":"<alasan singkat Bahasa Indonesia>"}`
	user := fmt.Sprintf("Arah transaksi: %s (in = uang masuk ke bank, out = uang keluar dari bank)\nDeskripsi transaksi: %s", direction, text)

	body, err := json.Marshal(chatRequest{
		Model:          l.Model,
		Temperature:    0,
		ResponseFormat: map[string]string{"type": "json_object"},
		Messages:       []chatMessage{{Role: "system", Content: system}, {Role: "user", Content: user}},
	})
	if err != nil {
		return Suggestion{}, fmt.Errorf("llm: encode request: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, l.BaseURL+"/chat/completions", bytes.NewReader(body))
	if err != nil {
		return Suggestion{}, fmt.Errorf("llm: request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+l.APIKey)

	resp, err := l.Client.Do(req)
	if err != nil {
		return Suggestion{}, fmt.Errorf("llm: %w", err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return Suggestion{}, fmt.Errorf("llm: read response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return Suggestion{}, fmt.Errorf("llm: status %d: %s", resp.StatusCode, truncate(string(raw), 200))
	}
	var out chatResponse
	if err := json.Unmarshal(raw, &out); err != nil {
		return Suggestion{}, fmt.Errorf("llm: decode response: %w", err)
	}
	if len(out.Choices) == 0 {
		return Suggestion{}, errors.New("llm: respons tanpa pilihan")
	}
	content := stripCodeFence(out.Choices[0].Message.Content)
	var parsed struct {
		AccountCode string  `json:"account_code"`
		Confidence  float64 `json:"confidence"`
		Reasoning   string  `json:"reasoning"`
	}
	if err := json.Unmarshal([]byte(content), &parsed); err != nil {
		return Suggestion{}, fmt.Errorf("llm: jawaban bukan JSON valid: %w", err)
	}
	parsed.AccountCode = strings.TrimSpace(parsed.AccountCode)
	if !ValidForDirection(parsed.AccountCode, direction) {
		return Suggestion{}, fmt.Errorf("llm: akun %q tidak valid untuk arah %s", parsed.AccountCode, direction)
	}
	conf := parsed.Confidence
	if conf < 0 {
		conf = 0
	} else if conf > 1 {
		conf = 1
	}
	reasoning := strings.TrimSpace(parsed.Reasoning)
	if reasoning == "" {
		reasoning = "Saran dari model LLM."
	}
	return Suggestion{
		AccountCode: parsed.AccountCode,
		Label:       accountName(parsed.AccountCode),
		Confidence:  conf,
		Reasoning:   reasoning,
		Source:      "llm",
	}, nil
}

func stripCodeFence(s string) string {
	s = strings.TrimSpace(s)
	if strings.HasPrefix(s, "```") {
		if i := strings.IndexByte(s, '\n'); i >= 0 {
			s = s[i+1:]
		}
		s = strings.TrimSuffix(strings.TrimSpace(s), "```")
	}
	return strings.TrimSpace(s)
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n] + "…"
}
