package agent

import (
	"fmt"
	"strconv"
	"strings"

	"kenshi/internal/ledger"
)

// Draft is a proposed journal entry before it is saved or posted.
type Draft struct {
	Date        string        `json:"date"`
	Description string        `json:"description"`
	Lines       []ledger.Line `json:"lines"`
	Confidence  float64       `json:"confidence"`
	Reasoning   string        `json:"reasoning"`
}

// BankDraftInput is everything needed to draft the journal for one bank
// transaction, optionally reconciled against a supporting document.
type BankDraftInput struct {
	Item               ParsedItem
	Suggestion         Suggestion
	MatchedDescription string // invoice description, used when matched
	MatchNote          string // e.g. "INV-BBG-1127 · UD Biji Kopi Gayo · selisih 1 hari"
	MatchedTax         int64  // PPN stated on the matched document (0 = none)
}

// BuildBankDraft turns a bank transaction into a balanced journal:
//
//	out: Dr <category> / Cr Bank
//	in:  Dr Bank / Cr <category>
//
// When the matched document states a PPN amount (included in the bank total),
// the journal splits it out: outflows debit PPN Masukan (1-1400), inflows
// credit PPN Keluaran (2-2000). A matched invoice raises confidence to ≥ 0.97.
func BuildBankDraft(in BankDraftInput) (Draft, error) {
	if in.Item.Direction != "in" && in.Item.Direction != "out" {
		return Draft{}, fmt.Errorf("arah transaksi tidak dikenal: %q", in.Item.Direction)
	}
	if in.Item.Amount <= 0 {
		return Draft{}, fmt.Errorf("nominal transaksi harus positif")
	}
	desc := in.Item.Description
	if in.MatchedDescription != "" {
		desc = in.MatchedDescription
	}
	conf := in.Suggestion.Confidence
	reasoning := in.Suggestion.Reasoning
	if in.MatchNote != "" {
		if conf < 0.97 {
			conf = 0.97
		}
		reasoning = strings.TrimSpace(reasoning + " Dicocokkan dengan " + in.MatchNote + " (nominal sama).")
	}
	if in.MatchedTax < 0 || in.MatchedTax >= in.Item.Amount {
		return Draft{}, fmt.Errorf("nominal PPN pada dokumen tidak valid")
	}
	var lines []ledger.Line
	switch {
	case in.MatchedTax > 0 && in.Item.Direction == "in":
		base := in.Item.Amount - in.MatchedTax
		lines = []ledger.Line{
			{AccountCode: ledger.AccountBank, Debit: in.Item.Amount, Memo: desc},
			{AccountCode: in.Suggestion.AccountCode, Credit: base, Memo: desc},
			{AccountCode: ledger.AccountVATOut, Credit: in.MatchedTax, Memo: "PPN Keluaran · " + desc},
		}
		reasoning = strings.TrimSpace(fmt.Sprintf("%s Dokumen mencantumkan PPN %s yang dipisahkan sebagai PPN Keluaran (2-2000).", reasoning, rupiah(in.MatchedTax)))
	case in.MatchedTax > 0 && in.Item.Direction == "out":
		base := in.Item.Amount - in.MatchedTax
		lines = []ledger.Line{
			{AccountCode: in.Suggestion.AccountCode, Debit: base, Memo: desc},
			{AccountCode: ledger.AccountVATIn, Debit: in.MatchedTax, Memo: "PPN Masukan · " + desc},
			{AccountCode: ledger.AccountBank, Credit: in.Item.Amount, Memo: desc},
		}
		reasoning = strings.TrimSpace(fmt.Sprintf("%s Dokumen mencantumkan PPN %s yang dipisahkan sebagai PPN Masukan (1-1400).", reasoning, rupiah(in.MatchedTax)))
	case in.Item.Direction == "in":
		lines = []ledger.Line{
			{AccountCode: ledger.AccountBank, Debit: in.Item.Amount, Memo: desc},
			{AccountCode: in.Suggestion.AccountCode, Credit: in.Item.Amount, Memo: desc},
		}
	default:
		lines = []ledger.Line{
			{AccountCode: in.Suggestion.AccountCode, Debit: in.Item.Amount, Memo: desc},
			{AccountCode: ledger.AccountBank, Credit: in.Item.Amount, Memo: desc},
		}
	}
	if err := ledger.ValidateLines(lines); err != nil {
		return Draft{}, err
	}
	return Draft{Date: in.Item.Date, Description: desc, Lines: lines, Confidence: conf, Reasoning: reasoning}, nil
}

// DocDraftInput is everything needed to draft the accrual journal for a
// supporting document that has no matching bank line.
type DocDraftInput struct {
	Item       ParsedItem
	Suggestion Suggestion
}

// BuildStandaloneDraft drafts an accrual entry for a document with no bank
// counterpart:
//
//	vendor invoice (out): Dr <category> / Cr Utang Usaha
//	sales invoice (in):   Dr Piutang Usaha / Cr <category>
//
// A PPN amount stated on the document is split out (PPN Masukan debit for
// vendor bills, PPN Keluaran credit for sales invoices), leaving the base
// amount on the category account. Confidence is discounted slightly because
// nothing in the bank confirms the document.
func BuildStandaloneDraft(in DocDraftInput) (Draft, error) {
	if in.Item.Direction != "in" && in.Item.Direction != "out" {
		return Draft{}, fmt.Errorf("arah dokumen tidak dikenal: %q", in.Item.Direction)
	}
	if in.Item.Amount <= 0 {
		return Draft{}, fmt.Errorf("nominal dokumen harus positif")
	}
	if in.Item.TaxAmount < 0 || in.Item.TaxAmount >= in.Item.Amount {
		return Draft{}, fmt.Errorf("nominal PPN pada dokumen tidak valid")
	}
	desc := in.Item.Description
	conf := in.Suggestion.Confidence * 0.95
	if conf > 0.88 {
		conf = 0.88
	}
	reasoning := strings.TrimSpace(in.Suggestion.Reasoning + " Dokumen belum cocok dengan mutasi bank; dibuat draf akrual.")
	var lines []ledger.Line
	// When structured line items sum cleanly to base amount (total - tax),
	// classify each item independently into one balanced multi-line journal.
	if len(in.Item.LineItems) >= 2 {
		var sumItems int64
		for _, li := range in.Item.LineItems {
			sumItems += li.Amount
		}
		base := in.Item.Amount - in.Item.TaxAmount
		if sumItems == base {
			if in.Item.Direction == "out" {
				for _, li := range in.Item.LineItems {
					sug := Classify(li.Description, "out")
					lines = append(lines, ledger.Line{
						AccountCode: sug.AccountCode,
						Debit:       li.Amount,
						Memo:        li.Description,
					})
				}
				if in.Item.TaxAmount > 0 {
					lines = append(lines, ledger.Line{
						AccountCode: ledger.AccountVATIn,
						Debit:       in.Item.TaxAmount,
						Memo:        "PPN Masukan · " + desc,
					})
				}
				lines = append(lines, ledger.Line{
					AccountCode: ledger.AccountPayable,
					Credit:      in.Item.Amount,
					Memo:        desc,
				})
			} else {
				lines = append(lines, ledger.Line{
					AccountCode: ledger.AccountReceivable,
					Debit:       in.Item.Amount,
					Memo:        desc,
				})
				for _, li := range in.Item.LineItems {
					sug := Classify(li.Description, "in")
					lines = append(lines, ledger.Line{
						AccountCode: sug.AccountCode,
						Credit:      li.Amount,
						Memo:        li.Description,
					})
				}
				if in.Item.TaxAmount > 0 {
					lines = append(lines, ledger.Line{
						AccountCode: ledger.AccountVATOut,
						Credit:      in.Item.TaxAmount,
						Memo:        "PPN Keluaran · " + desc,
					})
				}
			}
			reasoning = strings.TrimSpace(fmt.Sprintf("%s Dipecah menjadi %d pos item sesuai faktur.", reasoning, len(in.Item.LineItems)))
		}
	}
	if len(lines) == 0 {
		switch {
		case in.Item.TaxAmount > 0 && in.Item.Direction == "in":
			base := in.Item.Amount - in.Item.TaxAmount
			lines = []ledger.Line{
				{AccountCode: ledger.AccountReceivable, Debit: in.Item.Amount, Memo: desc},
				{AccountCode: in.Suggestion.AccountCode, Credit: base, Memo: desc},
				{AccountCode: ledger.AccountVATOut, Credit: in.Item.TaxAmount, Memo: "PPN Keluaran · " + desc},
			}
			reasoning = strings.TrimSpace(fmt.Sprintf("%s PPN %s dipisahkan sebagai PPN Keluaran (2-2000).", reasoning, rupiah(in.Item.TaxAmount)))
		case in.Item.TaxAmount > 0 && in.Item.Direction == "out":
			base := in.Item.Amount - in.Item.TaxAmount
			lines = []ledger.Line{
				{AccountCode: in.Suggestion.AccountCode, Debit: base, Memo: desc},
				{AccountCode: ledger.AccountVATIn, Debit: in.Item.TaxAmount, Memo: "PPN Masukan · " + desc},
				{AccountCode: ledger.AccountPayable, Credit: in.Item.Amount, Memo: desc},
			}
			reasoning = strings.TrimSpace(fmt.Sprintf("%s PPN %s dipisahkan sebagai PPN Masukan (1-1400).", reasoning, rupiah(in.Item.TaxAmount)))
		case in.Item.Direction == "in":
			lines = []ledger.Line{
				{AccountCode: ledger.AccountReceivable, Debit: in.Item.Amount, Memo: desc},
				{AccountCode: in.Suggestion.AccountCode, Credit: in.Item.Amount, Memo: desc},
			}
		default:
			lines = []ledger.Line{
				{AccountCode: in.Suggestion.AccountCode, Debit: in.Item.Amount, Memo: desc},
				{AccountCode: ledger.AccountPayable, Credit: in.Item.Amount, Memo: desc},
			}
		}
	}
	if err := ledger.ValidateLines(lines); err != nil {
		return Draft{}, err
	}
	return Draft{Date: in.Item.Date, Description: desc, Lines: lines, Confidence: conf, Reasoning: reasoning}, nil
}

// rupiah is a tiny local formatter for reasoning strings ("Rp1.650.000").
func rupiah(n int64) string {
	neg := n < 0
	if neg {
		n = -n
	}
	s := strconv.FormatInt(n, 10)
	var b strings.Builder
	first := len(s) % 3
	if first == 0 {
		first = 3
	}
	b.WriteString(s[:first])
	for i := first; i < len(s); i += 3 {
		b.WriteByte('.')
		b.WriteString(s[i : i+3])
	}
	if neg {
		return "-Rp" + b.String()
	}
	return "Rp" + b.String()
}

// MatchNote builds the human-readable reconciliation note shown in the
// journal's reasoning and stored as a citation.
func MatchNote(reference, counterparty string, dayGap int) string {
	label := strings.TrimSpace(counterparty)
	if reference != "" && label != "" {
		label = reference + " · " + label
	} else if reference != "" {
		label = reference
	}
	return fmt.Sprintf("%s · selisih %d hari", label, dayGap)
}
