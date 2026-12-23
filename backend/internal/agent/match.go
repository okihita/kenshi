package agent

import (
	"sort"
	"strings"
	"time"
)

// MatchCandidate is the minimal view of an item needed to pair a bank line
// with a supporting document.
type MatchCandidate struct {
	Date      string // YYYY-MM-DD
	Amount    int64
	Direction string // in | out
	Text      string // description + counterparty
	Reference string // invoice number, if any
}

// Match pairs a bank item with a supporting document item. Indices refer to
// the slices passed to MatchInvoices.
type Match struct {
	BankIndex int
	DocIndex  int
	Score     float64
	DayGap    int
}

var stopTokens = map[string]struct{}{
	"pt": {}, "cv": {}, "ud": {}, "tbk": {}, "perseroan": {}, "terbatas": {},
	"transfer": {}, "trf": {}, "dari": {}, "ke": {}, "kepada": {}, "untuk": {},
	"pembayaran": {}, "bayar": {}, "masuk": {}, "keluar": {}, "bank": {}, "bca": {},
	"indonesia": {}, "dan": {}, "the": {}, "of": {}, "and": {}, "inv": {},
	"invoice": {}, "faktur": {}, "nomor": {}, "no": {}, "atas": {}, "nama": {}, "dengan": {},
}

func tokenize(s string) map[string]struct{} {
	lower := strings.ToLower(s)
	fields := strings.FieldsFunc(lower, func(r rune) bool {
		return !(r >= 'a' && r <= 'z') && !(r >= '0' && r <= '9')
	})
	set := make(map[string]struct{}, len(fields))
	for _, f := range fields {
		if len(f) < 3 {
			continue
		}
		if _, stop := stopTokens[f]; stop {
			continue
		}
		set[f] = struct{}{}
	}
	return set
}

func countOverlap(a, b map[string]struct{}) int {
	n := 0
	for k := range a {
		if _, ok := b[k]; ok {
			n++
		}
	}
	return n
}

func dayGap(a, b string) (int, bool) {
	ta, err := time.Parse("2006-01-02", a)
	if err != nil {
		return 0, false
	}
	tb, err := time.Parse("2006-01-02", b)
	if err != nil {
		return 0, false
	}
	days := int(ta.Sub(tb).Hours() / 24)
	if days < 0 {
		days = -days
	}
	return days, true
}

type scoredMatch struct {
	Match
}

// MatchInvoices pairs bank lines with supporting documents (vendor invoices,
// receipts, sales invoices). A pair requires the same direction, an exact
// amount, a date gap of at most maxDays, and at least one shared significant
// token (or a shared invoice-number token, which counts double). Matches are
// assigned greedily, best score first, one-to-one.
func MatchInvoices(banks, docs []MatchCandidate, maxDays int) []Match {
	if maxDays <= 0 {
		maxDays = 7
	}
	var pairs []Match
	for bi, b := range banks {
		if b.Direction == "" {
			continue
		}
		bt := tokenize(b.Text)
		for di, d := range docs {
			if d.Direction != b.Direction || d.Amount != b.Amount || b.Amount <= 0 {
				continue
			}
			gap, ok := dayGap(b.Date, d.Date)
			if !ok || gap > maxDays {
				continue
			}
			overlap := countOverlap(bt, tokenize(d.Text))
			refOverlap := 0
			if d.Reference != "" {
				rt := tokenize(d.Reference)
				refOverlap = countOverlap(bt, rt)
			}
			if overlap == 0 && refOverlap == 0 {
				continue
			}
			score := float64(overlap) + 2*float64(refOverlap) + (1-float64(gap)/float64(maxDays+1))*0.5
			pairs = append(pairs, Match{BankIndex: bi, DocIndex: di, Score: score, DayGap: gap})
		}
	}
	sort.SliceStable(pairs, func(i, j int) bool {
		if pairs[i].Score != pairs[j].Score {
			return pairs[i].Score > pairs[j].Score
		}
		if pairs[i].DayGap != pairs[j].DayGap {
			return pairs[i].DayGap < pairs[j].DayGap
		}
		if pairs[i].BankIndex != pairs[j].BankIndex {
			return pairs[i].BankIndex < pairs[j].BankIndex
		}
		return pairs[i].DocIndex < pairs[j].DocIndex
	})
	usedBank := map[int]bool{}
	usedDoc := map[int]bool{}
	out := make([]Match, 0, len(pairs))
	for _, p := range pairs {
		if usedBank[p.BankIndex] || usedDoc[p.DocIndex] {
			continue
		}
		usedBank[p.BankIndex] = true
		usedDoc[p.DocIndex] = true
		out = append(out, p)
	}
	return out
}
