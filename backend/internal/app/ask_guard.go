package app

import (
	"regexp"
	"strings"
)

// Shared pure helpers for the "Tanya buku" assistant: read-only guardrails,
// deep-link actions, scope label and context sanitising. Mirrors
// frontend/src/lib/assistant.ts.

type GuardAnswer struct {
	Intent  string
	Answer  string
	Actions []AskAction
}

const askActionVerbs = `buat|buatkan|membuat|tambah|tambahin|tambahkan|menambah|menambahkan|masukkan|memasukkan|input|unggah|upload|mengunggah|posting|memposting|postingkan|setujui|menyetujui|setujukan|approve|tolak|menolak|reject|batalkan|membatalkan|reverse|hapus|menghapus|delete|ubah|mengubah|ganti|mengganti|jalankan|menjalankan|reset|mereset|tutup|menutup|kunci|mengunci|close`

var (
	imperativeRE = regexp.MustCompile(`(?i)^(tolong|silakan|silahkan|coba|mohon|segera|langsung)?\s*(kamu\s+)?(` + askActionVerbs + `)\b`)
	requestRE    = regexp.MustCompile(`(?i)\b(bisa|bisakah|boleh|dapat|mau|ingin|hendak|pingin|pengen)\b[^.?!\n]*\b(` + askActionVerbs + `)\b`)

	guardActionRE = regexp.MustCompile(`(?i)\b(setujui|menyetujui|setujukan|approve|tolak|menolak|reject|batalkan|membatalkan|reverse|balik|posting|memposting|postingkan)\b`)
	guardBoxRE    = regexp.MustCompile(`(?i)\b(buat|buatkan|membuat|tambah|tambahin|tambahkan|menambah|menambahkan|masukkan|memasukkan|input|unggah|upload|mengunggah|jalankan|menjalankan)\b`)
	guardCloseRE  = regexp.MustCompile(`(?i)\b(tutup|menutup|kunci|mengunci|close)\b`)
	guardResetRE  = regexp.MustCompile(`(?i)\b(reset|mereset)\b`)
)

var outOfScopePatterns = []*regexp.Regexp{
	regexp.MustCompile(`(?i)\bcaption\b`),
	regexp.MustCompile(`(?i)\binstagram\b`),
	regexp.MustCompile(`(?i)\bpuisi\b`),
	regexp.MustCompile(`(?i)\bpantun\b`),
	regexp.MustCompile(`(?i)\bsajak\b`),
	regexp.MustCompile(`(?i)\bresep\b`),
	regexp.MustCompile(`(?i)\bmasakan\b`),
	regexp.MustCompile(`(?i)\bcuaca\b`),
	regexp.MustCompile(`(?i)\bberita\b`),
	regexp.MustCompile(`(?i)\bterjemah(kan)?\b`),
	regexp.MustCompile(`(?i)\blagu\b`),
	regexp.MustCompile(`(?i)\blirik\b`),
	regexp.MustCompile(`(?i)\blelucon\b`),
	regexp.MustCompile(`(?i)\bcurhat\b`),
	regexp.MustCompile(`(?i)\bcoding\b`),
	regexp.MustCompile(`(?i)\bpython\b`),
	regexp.MustCompile(`(?i)\bjavascript\b`),
	regexp.MustCompile(`(?i)\bpolitik\b`),
	regexp.MustCompile(`(?i)\bolahraga\b`),
	regexp.MustCompile(`(?i)\bfilm\b`),
	regexp.MustCompile(`(?i)\bgame\b`),
	regexp.MustCompile(`(?i)\bkripto\b`),
	regexp.MustCompile(`(?i)\bbitcoin\b`),
	regexp.MustCompile(`(?i)\bcrypto\b`),
}

const guardActionAnswer = "Saya hanya membaca buku besar — saya tidak bisa membuat, mengubah, menyetujui, menolak, membatalkan, atau memposting jurnal. Gunakan halaman yang sesuai: AI Box untuk dokumen baru, Persetujuan untuk draf, dan Tutup periode untuk mengunci periode."

const guardScopeAnswer = "Saya hanya menjawab pertanyaan tentang pembukuan dan angka di buku besar — misalnya margin, penjualan, saldo kas, pajak, atau draf yang menunggu persetujuan. Saya tidak bisa membantu topik lain."

func guardActionsFor(question string) []AskAction {
	actions := []AskAction{}
	push := func(label, href string) {
		for _, a := range actions {
			if a.Href == href {
				return
			}
		}
		actions = append(actions, AskAction{Label: label, Href: href})
	}
	if guardActionRE.MatchString(question) {
		push("Buka Persetujuan", "/review")
	}
	if guardBoxRE.MatchString(question) {
		push("Masuk ke AI Box", "/box")
	}
	if guardCloseRE.MatchString(question) {
		push("Tutup periode", "/kepatuhan/tutup")
	}
	if guardResetRE.MatchString(question) {
		push("Pengaturan", "/settings")
	}
	if len(actions) > 3 {
		actions = actions[:3]
	}
	return actions
}

// guardQuestion returns a refusal for write requests and clearly unrelated
// topics; nil means the question can go to normal ledger intent routing.
func guardQuestion(raw string) *GuardAnswer {
	question := strings.TrimSpace(raw)
	if question == "" {
		return nil
	}
	for _, re := range outOfScopePatterns {
		if re.MatchString(question) {
			return &GuardAnswer{
				Intent: "guard_scope", Answer: guardScopeAnswer,
				Actions: []AskAction{{Label: "Buka ringkasan", Href: "/"}},
			}
		}
	}
	if imperativeRE.MatchString(question) || requestRE.MatchString(question) {
		return &GuardAnswer{Intent: "guard_action", Answer: guardActionAnswer, Actions: guardActionsFor(question)}
	}
	return nil
}

func actionsForIntent(intent string, pendingCount int) []AskAction {
	switch intent {
	case "margin", "expenses", "revenue", "profit":
		return []AskAction{{Label: "Buka laba rugi", Href: "/ledger?tab=pl"}}
	case "cash", "receivables_payables":
		return []AskAction{{Label: "Buka neraca saldo", Href: "/ledger?tab=tb"}}
	case "tax":
		return []AskAction{{Label: "Buka PPN", Href: "/ledger?tab=tax"}}
	case "pending":
		label := "Buka persetujuan"
		if pendingCount > 0 {
			label = "Tinjau " + itoa(pendingCount) + " draf"
		}
		return []AskAction{{Label: label, Href: "/review"}}
	case "summary":
		return []AskAction{{Label: "Buka buku besar", Href: "/ledger"}}
	default:
		return []AskAction{}
	}
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	buf := make([]byte, 0, 12)
	for n > 0 {
		buf = append(buf, byte('0'+n%10))
		n /= 10
	}
	if neg {
		buf = append(buf, '-')
	}
	for i, j := 0, len(buf)-1; i < j; i, j = i+1, j-1 {
		buf[i], buf[j] = buf[j], buf[i]
	}
	return string(buf)
}

func formatScopeLabel(postedCount int, monthLabels []string) string {
	seen := map[string]bool{}
	unique := make([]string, 0, len(monthLabels))
	for _, label := range monthLabels {
		label = strings.TrimSpace(label)
		if label != "" && !seen[label] {
			seen[label] = true
			unique = append(unique, label)
		}
	}
	if len(unique) == 0 {
		return "Belum ada jurnal posted"
	}
	rangeLabel := unique[0]
	if len(unique) > 1 {
		rangeLabel = unique[0] + "–" + unique[len(unique)-1]
	}
	return "Dihitung dari " + itoa(postedCount) + " jurnal posted · " + rangeLabel
}

func sanitizeAskContext(c AskContext) AskContext {
	clean := func(v string) string {
		v = strings.TrimSpace(v)
		return truncateRunes(v, 64)
	}
	return AskContext{
		Route: clean(c.Route), RouteLabel: clean(c.RouteLabel), Tab: clean(c.Tab),
		Month: clean(c.Month), JournalID: clean(c.JournalID), DraftID: clean(c.DraftID),
	}
}

func askAuditDetail(intent string, c AskContext) map[string]any {
	detail := map[string]any{"intent": intent}
	if c.Route != "" {
		detail["route"] = c.Route
	}
	if c.Tab != "" {
		detail["tab"] = c.Tab
	}
	if c.Month != "" {
		detail["month"] = c.Month
	}
	if c.JournalID != "" {
		detail["journal_id"] = c.JournalID
	}
	if c.DraftID != "" {
		detail["draft_id"] = c.DraftID
	}
	return detail
}
