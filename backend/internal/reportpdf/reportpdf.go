package reportpdf

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

//go:embed template.typ
var templateSource string

// ErrUnavailable is returned when the typst binary is not installed in the runtime.
var ErrUnavailable = errors.New("typst binary tidak tersedia di server")

type SummaryKPIs struct {
	Revenue     int64 `json:"revenue"`
	NetProfit   int64 `json:"net_profit"`
	TotalAssets int64 `json:"total_assets"`
	CashAndBank int64 `json:"cash_and_bank"`
}

// Payload is serialized to data.json and consumed strictly via Typst json("data.json").
// Zero user strings are ever interpolated into Typst source.
type Payload struct {
	CompanyName    string      `json:"company_name"`
	Framework      string      `json:"framework"`
	FrameworkLabel string      `json:"framework_label"`
	Status         string      `json:"status"`
	GeneratedAt    string      `json:"generated_at"`
	GeneratedLabel string      `json:"generated_label"`
	Profile        any         `json:"profile"`
	Period         any         `json:"period"`
	Summary        SummaryKPIs `json:"summary"`
	Statements     any         `json:"statements"`
	Validations    any         `json:"validations"`
	Tax            any         `json:"tax"`
	Disclosures    any         `json:"disclosures"`
}

func typstBin() string {
	if custom := strings.TrimSpace(os.Getenv("KENSHI_TYPST_BIN")); custom != "" {
		return custom
	}
	if p, err := exec.LookPath("typst"); err == nil {
		return p
	}
	// Common macOS Homebrew location if launched from minimal PATH.
	for _, candidate := range []string{"/opt/homebrew/bin/typst", "/usr/local/bin/typst"} {
		if st, err := os.Stat(candidate); err == nil && !st.IsDir() {
			return candidate
		}
	}
	return ""
}

// RenderPDF compiles the embedded Typst template with payload passed through data.json.
func RenderPDF(ctx context.Context, payload Payload) ([]byte, error) {
	bin := typstBin()
	if bin == "" {
		return nil, ErrUnavailable
	}

	rawJSON, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("marshal report payload: %w", err)
	}

	tmpDir, err := os.MkdirTemp("", "kenshi-report-pdf-*")
	if err != nil {
		return nil, fmt.Errorf("create temp dir: %w", err)
	}
	defer os.RemoveAll(tmpDir)

	tmplPath := filepath.Join(tmpDir, "template.typ")
	dataPath := filepath.Join(tmpDir, "data.json")
	outPath := filepath.Join(tmpDir, "report.pdf")

	if err := os.WriteFile(tmplPath, []byte(templateSource), 0o600); err != nil {
		return nil, fmt.Errorf("write template: %w", err)
	}
	if err := os.WriteFile(dataPath, rawJSON, 0o600); err != nil {
		return nil, fmt.Errorf("write data.json: %w", err)
	}

	cctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()

	cmd := exec.CommandContext(cctx, bin, "compile", "--root", tmpDir, tmplPath, outPath)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(stderr.String())
		if len(msg) > 400 {
			msg = msg[:400]
		}
		if msg != "" {
			return nil, fmt.Errorf("typst compile failed: %w: %s", err, msg)
		}
		return nil, fmt.Errorf("typst compile failed: %w", err)
	}

	pdfBytes, err := os.ReadFile(outPath)
	if err != nil {
		return nil, fmt.Errorf("read pdf output: %w", err)
	}
	if !bytes.HasPrefix(pdfBytes, []byte("%PDF-")) {
		return nil, errors.New("typst output is not a valid PDF")
	}
	return pdfBytes, nil
}

// RenderTypstSource returns a self-contained .typ file with payload embedded as a
// JSON string literal parsed via json(bytes(...)), preventing code injection.
func RenderTypstSource(payload Payload) (string, error) {
	rawJSON, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return "", fmt.Errorf("marshal report payload: %w", err)
	}
	quoted, err := json.Marshal(string(rawJSON))
	if err != nil {
		return "", fmt.Errorf("quote json payload: %w", err)
	}
	replaced := strings.Replace(
		templateSource,
		`#let data = json("data.json")`,
		fmt.Sprintf("#let data = json(bytes(%s))", string(quoted)),
		1,
	)
	if replaced == templateSource {
		return "", errors.New("template data anchor missing")
	}
	return replaced, nil
}
