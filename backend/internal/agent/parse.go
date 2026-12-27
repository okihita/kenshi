// Package agent is the "AI" side of Kenshi: it reads source documents,
// categorises transactions, matches invoices to bank lines, drafts balanced
// double-entry journals and answers questions about the books.
//
// Everything here is deterministic and unit-testable; an optional LLM
// (llm.go) can suggest categories for items the rules cannot place.
package agent

import (
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// ErrUnreadableDocument means the file did not contain anything the parsers
// could turn into transactions.
var ErrUnreadableDocument = errors.New("dokumen tidak berisi data yang bisa dibaca")

// Item kinds (what a source item represents in the pipeline).
const (
	ItemKindBank = "bank"
	ItemKindDoc  = "doc"
)

// Document kinds.
const (
	DocKindBankStatement = "bank_statement"
	DocKindInvoice       = "invoice"
	DocKindSalesInvoice  = "sales_invoice"
	DocKindReceipt       = "receipt"
)

// LineItem is one itemized line on an invoice/receipt (e.g. coffee purchase + shipping).
type LineItem struct {
	Description string `json:"description"`
	Amount      int64  `json:"amount"`
}

// ParsedItem is one normalised transaction or supporting document row.
type ParsedItem struct {
	Kind         string     `json:"kind"` // bank | doc
	Date         string     `json:"date"` // YYYY-MM-DD
	Description  string     `json:"description"`
	Counterparty string     `json:"counterparty,omitempty"`
	Reference    string     `json:"reference,omitempty"`
	Amount       int64      `json:"amount"`               // always positive rupiah (incl. PPN when stated)
	TaxAmount    int64      `json:"tax_amount,omitempty"` // PPN stated on the document (0 = none)
	Direction    string     `json:"direction"`            // in | out
	LineItems    []LineItem `json:"line_items,omitempty"`
	Raw          string     `json:"raw"`
}

// ParseDocument sniffs the format and returns the document kind plus parsed items.
func ParseDocument(filename, content string) (string, []ParsedItem, error) {
	content = strings.TrimPrefix(content, "\uFEFF")
	trimmed := strings.TrimSpace(content)
	if trimmed == "" {
		return "", nil, fmt.Errorf("%w: dokumen kosong", ErrUnreadableDocument)
	}
	ext := strings.ToLower(filepath.Ext(filename))
	switch {
	case ext == ".json" || strings.HasPrefix(trimmed, "{") || strings.HasPrefix(trimmed, "["):
		return parseJSONDocument(trimmed)
	case ext == ".csv" || looksLikeBankCSV(trimmed):
		return parseBankCSV(trimmed)
	default:
		return parseKeyValueDocument(filename, content)
	}
}

// ---------------------------------------------------------------------------
// Dates & amounts (Indonesian formats)
// ---------------------------------------------------------------------------

var idMonthWords = map[string]string{
	"januari": "January", "jan": "Jan",
	"februari": "February", "pebruari": "February", "feb": "Feb", "peb": "Feb",
	"maret": "March", "mar": "Mar",
	"april": "April", "apr": "Apr",
	"mei":  "May",
	"juni": "June", "jun": "Jun",
	"juli": "July", "jul": "Jul",
	"agustus": "August", "agu": "Aug", "ags": "Aug", "agt": "Aug",
	"september": "September", "sep": "Sep", "sept": "Sep",
	"oktober": "October", "okt": "Oct",
	"november": "November", "nov": "Nov",
	"desember": "December", "des": "Dec",
}

func normalizeMonthWords(s string) string {
	words := strings.Fields(s)
	for i, w := range words {
		clean := strings.Trim(strings.ToLower(w), ".,")
		if en, ok := idMonthWords[clean]; ok {
			words[i] = en
		}
	}
	return strings.Join(words, " ")
}

var dateLayouts = []string{
	"2006-01-02", "2006/01/02", "2006.01.02",
	"2006-01-02T15:04:05", "2006-01-02 15:04:05",
	"02/01/2006", "02-01-2006", "02.01.2006",
	"2 Jan 2006", "02 Jan 2006", "2 January 2006", "02 January 2006",
	"Jan 2, 2006", "January 2, 2006",
	"2-Jan-2006", "02-Jan-2006",
}

// ParseDate accepts ISO dates and common Indonesian formats (DD/MM/YYYY,
// "12 Okt 2026", ...) and returns YYYY-MM-DD.
func ParseDate(s string) (string, error) {
	raw := strings.TrimSpace(s)
	if raw == "" {
		return "", errors.New("tanggal kosong")
	}
	s = normalizeMonthWords(raw)
	for _, layout := range dateLayouts {
		if t, err := time.Parse(layout, s); err == nil {
			return t.Format("2006-01-02"), nil
		}
	}
	return "", fmt.Errorf("tanggal %q tidak dikenali", raw)
}

// ParseAmount parses an Indonesian or English formatted rupiah value into an
// integer (no floats). "Rp 9.360.000,00", "9,360,000", "9360000", "(15.000)"
// and "-9.360.000" all work.
func ParseAmount(s string) (int64, error) {
	raw := strings.TrimSpace(s)
	if raw == "" {
		return 0, errors.New("nominal kosong")
	}
	neg := false
	t := raw
	if strings.HasPrefix(t, "(") && strings.HasSuffix(t, ")") {
		neg = true
		t = strings.TrimSuffix(strings.TrimPrefix(t, "("), ")")
	}
	up := strings.ToUpper(t)
	up = strings.NewReplacer("RP.", "", "RP", "", "IDR", "", " ", "", "\u00a0", "", "\u200b", "").Replace(up)
	if strings.HasSuffix(up, ",-") {
		up = strings.TrimSuffix(up, ",-")
	}
	if strings.HasPrefix(up, "-") {
		neg = !neg
		up = strings.TrimPrefix(up, "-")
	}
	if strings.HasPrefix(up, "+") {
		up = strings.TrimPrefix(up, "+")
	}
	if up == "" {
		return 0, fmt.Errorf("nominal %q tidak dikenali", raw)
	}
	for _, r := range up {
		if (r < '0' || r > '9') && r != '.' && r != ',' {
			return 0, fmt.Errorf("nominal %q tidak dikenali", raw)
		}
	}
	lastDot, lastComma := strings.LastIndexByte(up, '.'), strings.LastIndexByte(up, ',')
	var intPart string
	switch {
	case lastDot >= 0 && lastComma >= 0:
		if lastComma > lastDot { // 9.360.000,00 (ID): dot = thousands, comma = decimal
			intPart = strings.ReplaceAll(up[:lastComma], ".", "")
		} else { // 9,360,000.00 (EN)
			intPart = strings.ReplaceAll(up[:lastDot], ",", "")
		}
	case lastDot >= 0:
		intPart = thousandsOrDecimal(up, '.')
	case lastComma >= 0:
		intPart = thousandsOrDecimal(up, ',')
	default:
		intPart = up
	}
	if intPart == "" {
		return 0, fmt.Errorf("nominal %q tidak dikenali", raw)
	}
	n, err := strconv.ParseInt(intPart, 10, 64)
	if err != nil {
		return 0, fmt.Errorf("nominal %q tidak dikenali", raw)
	}
	if neg {
		n = -n
	}
	return n, nil
}

// thousandsOrDecimal decides whether a single separator is a thousands
// separator (every group after the first is exactly 3 digits) or a decimal
// point (in which case the fractional part is dropped).
func thousandsOrDecimal(s string, sep byte) string {
	parts := strings.Split(s, string(sep))
	if len(parts) >= 2 {
		ok := len(parts[0]) >= 1 && len(parts[0]) <= 3
		for _, p := range parts[1:] {
			if len(p) != 3 {
				ok = false
				break
			}
		}
		if ok {
			return strings.Join(parts, "")
		}
	}
	return parts[0]
}

// ---------------------------------------------------------------------------
// Bank statement CSV
// ---------------------------------------------------------------------------

func normHeader(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	var b strings.Builder
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
	}
	return b.String()
}

var (
	dateAliases   = []string{"tanggal", "tgl", "date", "transactiondate", "tanggaltransaksi", "postingdate", "tanggalvaluta", "valuta"}
	descAliases   = []string{"keterangan", "uraian", "deskripsi", "description", "memo", "remarks", "remark", "narasi", "catatan"}
	amountAliases = []string{"mutasi", "amount", "jumlah", "nominal", "nilai", "value"}
	debitAliases  = []string{"debit", "debet", "keluar", "pengeluaran", "moneyout", "db"}
	creditAliases = []string{"credit", "kredit", "masuk", "pemasukan", "moneyin", "cr"}
	dirAliases    = []string{"tipe", "type", "arah", "dk"}
	refAliases    = []string{"referensi", "ref", "nomorreferensi", "noreferensi", "refno"}
)

type bankColumns struct {
	date, desc, amount, debit, credit, direction, reference int
}

func matchHeader(row []string) (bankColumns, bool) {
	c := bankColumns{-1, -1, -1, -1, -1, -1, -1}
	for i, cell := range row {
		h := normHeader(cell)
		switch {
		case containsAlias(h, dateAliases):
			if c.date < 0 {
				c.date = i
			}
		case containsAlias(h, descAliases):
			if c.desc < 0 {
				c.desc = i
			}
		case containsAlias(h, amountAliases):
			if c.amount < 0 {
				c.amount = i
			}
		case containsAlias(h, debitAliases):
			if c.debit < 0 {
				c.debit = i
			}
		case containsAlias(h, creditAliases):
			if c.credit < 0 {
				c.credit = i
			}
		case containsAlias(h, dirAliases):
			if c.direction < 0 {
				c.direction = i
			}
		case containsAlias(h, refAliases):
			if c.reference < 0 {
				c.reference = i
			}
		}
	}
	ok := c.date >= 0 && (c.amount >= 0 || c.debit >= 0 || c.credit >= 0)
	return c, ok
}

func containsAlias(h string, aliases []string) bool {
	for _, a := range aliases {
		if h == a {
			return true
		}
	}
	return false
}

func looksLikeBankCSV(content string) bool {
	first := content
	if i := strings.IndexByte(content, '\n'); i >= 0 {
		first = content[:i]
	}
	sep := ","
	if strings.Count(first, ";") > strings.Count(first, ",") {
		sep = ";"
	}
	cols := strings.Split(first, sep)
	if len(cols) < 2 {
		return false
	}
	_, ok := matchHeader(cols)
	return ok
}

func parseBankCSV(content string) (string, []ParsedItem, error) {
	r := csv.NewReader(strings.NewReader(content))
	r.FieldsPerRecord = -1
	r.LazyQuotes = true
	r.TrimLeadingSpace = true
	first := content
	if i := strings.IndexByte(content, '\n'); i >= 0 {
		first = content[:i]
	}
	if strings.Count(first, ";") > strings.Count(first, ",") {
		r.Comma = ';'
	}
	rows, err := r.ReadAll()
	if err != nil {
		return "", nil, fmt.Errorf("%w: CSV tidak dapat dibaca: %v", ErrUnreadableDocument, err)
	}
	headerIdx := -1
	var cols bankColumns
	for i := 0; i < len(rows) && i < 15; i++ {
		if c, ok := matchHeader(rows[i]); ok {
			headerIdx, cols = i, c
			break
		}
	}
	if headerIdx < 0 {
		return "", nil, fmt.Errorf("%w: header mutasi bank tidak dikenali (butuh kolom tanggal dan nominal/debit/kredit)", ErrUnreadableDocument)
	}
	var items []ParsedItem
	for _, row := range rows[headerIdx+1:] {
		if item, ok := bankRowToItem(cols, row); ok {
			items = append(items, item)
		}
	}
	if len(items) == 0 {
		return "", nil, fmt.Errorf("%w: tidak ada baris mutasi yang valid", ErrUnreadableDocument)
	}
	return DocKindBankStatement, items, nil
}

func cell(row []string, i int) string {
	if i >= 0 && i < len(row) {
		return strings.TrimSpace(row[i])
	}
	return ""
}

func bankRowToItem(cols bankColumns, row []string) (ParsedItem, bool) {
	date, err := ParseDate(cell(row, cols.date))
	if err != nil {
		return ParsedItem{}, false
	}
	desc := cell(row, cols.desc)
	ref := cell(row, cols.reference)

	var amount int64
	direction := ""
	if cols.debit >= 0 || cols.credit >= 0 {
		if v, err := ParseAmount(cell(row, cols.debit)); err == nil && v != 0 {
			amount, direction = abs64(v), "out"
		} else if v, err := ParseAmount(cell(row, cols.credit)); err == nil && v != 0 {
			amount, direction = abs64(v), "in"
		}
	} else if cols.amount >= 0 {
		if v, err := ParseAmount(cell(row, cols.amount)); err == nil {
			switch {
			case v < 0:
				amount, direction = -v, "out"
			case v > 0:
				amount, direction = v, "in"
			}
		}
	}
	if cols.direction >= 0 {
		if d := parseDirection(cell(row, cols.direction)); d != "" && amount > 0 {
			direction = d
		}
	}
	if amount == 0 || direction == "" {
		return ParsedItem{}, false
	}
	rawParts := make([]string, 0, len(row))
	for _, c := range row {
		if c = strings.TrimSpace(c); c != "" {
			rawParts = append(rawParts, c)
		}
	}
	raw := strings.Join(rawParts, " | ")
	if desc == "" {
		desc = raw
	}
	return ParsedItem{
		Kind:        ItemKindBank,
		Date:        date,
		Description: desc,
		Reference:   ref,
		Amount:      amount,
		Direction:   direction,
		Raw:         raw,
	}, true
}

// parseDirection recognises bank-style direction markers.
func parseDirection(s string) string {
	switch strings.ToUpper(strings.TrimSpace(s)) {
	case "DB", "D", "DR", "DEBIT", "DEBET", "OUT", "KELUAR", "PENGELUARAN":
		return "out"
	case "CR", "C", "CREDIT", "KREDIT", "IN", "MASUK", "PEMASUKAN":
		return "in"
	}
	return ""
}

func abs64(v int64) int64 {
	if v < 0 {
		return -v
	}
	return v
}

// ---------------------------------------------------------------------------
// Key: value documents (invoice / receipt / sales invoice text files)
// ---------------------------------------------------------------------------

func parseKeyValueDocument(filename, content string) (string, []ParsedItem, error) {
	fields := map[string]string{}
	var lineItems []LineItem
	pendingDesc := ""

	isDescKey := func(k string) bool {
		switch k {
		case "description", "deskripsi", "keterangan", "uraian", "rincian", "item", "produk":
			return true
		}
		return false
	}
	isLineAmtKey := func(k string) bool {
		switch k {
		case "jumlah", "nominal", "harga", "subtotal", "amount", "nilai":
			return true
		}
		return false
	}

	for _, line := range strings.Split(content, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") || strings.HasPrefix(line, "//") {
			continue
		}
		i := strings.IndexAny(line, ":=")
		if i <= 0 {
			continue
		}
		key := normHeader(line[:i])
		val := strings.TrimSpace(line[i+1:])
		if key == "" || val == "" {
			continue
		}
		// Keep the first occurrence of header fields so trailing address/dept
		// lines (e.g. a second "Dari: Bagian Penagihan") do not overwrite them.
		if _, exists := fields[key]; !exists {
			fields[key] = val
		}
		// Collect ordered (Deskripsi, Jumlah) pairs into structured LineItems.
		if isDescKey(key) {
			pendingDesc = val
			continue
		}
		if isLineAmtKey(key) && pendingDesc != "" {
			if v, err := ParseAmount(val); err == nil && abs64(v) > 0 {
				lineItems = append(lineItems, LineItem{
					Description: pendingDesc,
					Amount:      abs64(v),
				})
				pendingDesc = ""
			}
		}
	}
	if len(fields) == 0 {
		return "", nil, fmt.Errorf("%w: format dokumen tidak dikenali (gunakan CSV mutasi bank atau dokumen 'kunci: nilai')", ErrUnreadableDocument)
	}
	get := func(keys ...string) string {
		for _, k := range keys {
			if v, ok := fields[k]; ok && strings.TrimSpace(v) != "" {
				return v
			}
		}
		return ""
	}

	dateRaw := get("tanggal", "tgl", "date", "invoicedate", "tanggalinvoice", "transactiondate", "tanggaltransaksi")
	// Grand-total keys MUST take precedence over generic line-level keys like "jumlah".
	totalRaw := get("totaltagihan", "grandtotal", "totalharga", "totalbayar", "total", "amount", "jumlah", "nominal", "harga", "nilai")
	if totalRaw == "" {
		return "", nil, fmt.Errorf("%w: dokumen tidak memiliki nominal (total/amount)", ErrUnreadableDocument)
	}
	date, err := ParseDate(dateRaw)
	if err != nil {
		return "", nil, fmt.Errorf("%w: %v", ErrUnreadableDocument, err)
	}
	amt, err := ParseAmount(totalRaw)
	if err != nil {
		return "", nil, fmt.Errorf("%w: %v", ErrUnreadableDocument, err)
	}
	amount := abs64(amt)
	tax, err := parseTaxField(get("ppn", "tax", "pajak", "jumlahppn", "nominalppn", "ppnamount", "ppnrp", "taxamount"), amount)
	if err != nil {
		return "", nil, fmt.Errorf("%w: %v", ErrUnreadableDocument, err)
	}

	customer := get("customer", "pelanggan", "pembeli", "kepada", "buyer", "client", "namapelanggan")
	vendor := get("vendor", "merchant", "supplier", "penjual", "toko", "namavendor", "namasupplier", "dari")
	description := get("description", "deskripsi", "keterangan", "memo", "uraian", "rincian", "item", "produk")
	if len(lineItems) >= 2 {
		description = fmt.Sprintf("%s (+%d item)", lineItems[0].Description, len(lineItems)-1)
	}
	reference := get("invoice", "invoiceno", "invoicenumber", "nofaktur", "nomorinvoice", "noinvoice", "ref", "referensi", "noreferensi")

	counterparty := vendor
	docKind := docKindFromText(get("type", "tipe", "jenis", "doctype", "jenisdokumen"), filename)
	if docKind == DocKindSalesInvoice || (docKind == "" && customer != "" && vendor == "") {
		docKind = DocKindSalesInvoice
		counterparty = customer
	} else if docKind == "" {
		docKind = DocKindInvoice
	}
	if customer != "" && vendor == "" && docKind == DocKindSalesInvoice {
		counterparty = customer
	}
	if counterparty == "" {
		counterparty = vendor
	}
	direction := "out"
	if docKind == DocKindSalesInvoice {
		direction = "in"
	}
	if d := parseDirection(get("direction", "arah")); d != "" {
		direction = d
	}
	if description == "" {
		base := strings.TrimSuffix(filename, filepath.Ext(filename))
		switch docKind {
		case DocKindSalesInvoice:
			description = "Penjualan kepada " + fallback(counterparty, base)
		default:
			description = "Pembelian dari " + fallback(counterparty, base)
		}
	}
	if amount == 0 {
		return "", nil, fmt.Errorf("%w: nominal dokumen nol", ErrUnreadableDocument)
	}
	raw := strings.TrimSpace(content)
	item := ParsedItem{
		Kind:         ItemKindDoc,
		Date:         date,
		Description:  description,
		Counterparty: counterparty,
		Reference:    reference,
		Amount:       amount,
		TaxAmount:    tax,
		Direction:    direction,
		LineItems:    lineItems,
		Raw:          raw,
	}
	return docKind, []ParsedItem{item}, nil
}

// parseTaxField reads an optional stated PPN amount from a document. It must
// be non-negative and smaller than the document total (which includes the tax).
func parseTaxField(raw string, total int64) (int64, error) {
	if strings.TrimSpace(raw) == "" {
		return 0, nil
	}
	v, err := ParseAmount(raw)
	if err != nil {
		return 0, fmt.Errorf("nominal PPN %q tidak dikenali", raw)
	}
	tax := abs64(v)
	if tax >= total {
		return 0, fmt.Errorf("nominal PPN (%d) harus lebih kecil dari total (%d)", tax, total)
	}
	return tax, nil
}

func fallback(v, alt string) string {
	if strings.TrimSpace(v) != "" {
		return v
	}
	return alt
}

func docKindFromText(v, filename string) string {
	s := strings.ToLower(strings.TrimSpace(v))
	switch {
	case s == "":
		return ""
	case strings.Contains(s, "sales") || strings.Contains(s, "penjualan") || strings.Contains(s, "jual"):
		return DocKindSalesInvoice
	case strings.Contains(s, "receipt") || strings.Contains(s, "struk") || strings.Contains(s, "kwitansi") || strings.Contains(s, "nota"):
		return DocKindReceipt
	case strings.Contains(s, "invoice") || strings.Contains(s, "tagihan") || strings.Contains(s, "faktur") || strings.Contains(s, "bill"):
		return DocKindInvoice
	}
	_ = filename
	return ""
}

// ---------------------------------------------------------------------------
// JSON documents (single object or array of objects)
// ---------------------------------------------------------------------------

func parseJSONDocument(content string) (string, []ParsedItem, error) {
	var raw any
	if err := json.Unmarshal([]byte(content), &raw); err != nil {
		return "", nil, fmt.Errorf("%w: JSON tidak valid: %v", ErrUnreadableDocument, err)
	}
	var objs []map[string]any
	switch v := raw.(type) {
	case []any:
		for _, e := range v {
			if m, ok := e.(map[string]any); ok {
				objs = append(objs, m)
			}
		}
	case map[string]any:
		objs = append(objs, v)
	default:
		return "", nil, fmt.Errorf("%w: JSON harus berupa objek atau array objek", ErrUnreadableDocument)
	}
	if len(objs) == 0 {
		return "", nil, fmt.Errorf("%w: JSON tidak berisi dokumen", ErrUnreadableDocument)
	}
	docKind := ""
	var items []ParsedItem
	for i, m := range objs {
		kind, item, err := jsonObjectToItem(m)
		if err != nil {
			return "", nil, fmt.Errorf("%w (objek %d): %v", ErrUnreadableDocument, i+1, err)
		}
		if docKind == "" {
			docKind = kind
		} else if docKind != kind {
			docKind = DocKindInvoice
		}
		items = append(items, item)
	}
	return docKind, items, nil
}

func jsonString(m map[string]any, keys ...string) string {
	for _, k := range keys {
		v, ok := m[k]
		if !ok || v == nil {
			continue
		}
		switch t := v.(type) {
		case string:
			if s := strings.TrimSpace(t); s != "" {
				return s
			}
		case float64:
			return strconv.FormatFloat(t, 'f', -1, 64)
		}
	}
	return ""
}

func jsonObjectToItem(m map[string]any) (string, ParsedItem, error) {
	date, err := ParseDate(jsonString(m, "date", "tanggal", "tgl", "transaction_date", "invoice_date"))
	if err != nil {
		return "", ParsedItem{}, err
	}
	amountRaw := jsonString(m, "amount", "total", "jumlah", "nominal", "nilai")
	amt, err := ParseAmount(amountRaw)
	if err != nil {
		return "", ParsedItem{}, err
	}
	tax, err := parseTaxField(jsonString(m, "ppn", "tax", "pajak", "tax_amount", "jumlah_ppn", "ppn_amount"), abs64(amt))
	if err != nil {
		return "", ParsedItem{}, err
	}
	vendor := jsonString(m, "vendor", "merchant", "supplier", "penjual", "toko")
	customer := jsonString(m, "customer", "pelanggan", "pembeli", "kepada", "buyer", "client")
	counterparty := jsonString(m, "counterparty")
	if counterparty == "" {
		counterparty = vendor
	}
	docKind := docKindFromText(jsonString(m, "type", "tipe", "jenis", "doc_type", "kind"), "")
	if docKind == "" {
		if customer != "" && vendor == "" {
			docKind = DocKindSalesInvoice
		} else {
			docKind = DocKindInvoice
		}
	}
	if customer != "" && vendor == "" {
		counterparty = customer
	}
	direction := "out"
	if docKind == DocKindSalesInvoice {
		direction = "in"
	}
	if d := parseDirection(jsonString(m, "direction", "arah")); d != "" {
		direction = d
	}
	desc := jsonString(m, "description", "deskripsi", "keterangan", "memo", "uraian", "item", "produk")
	if desc == "" {
		desc = "Transaksi " + fallback(counterparty, "tanpa nama")
	}
	ref := jsonString(m, "reference", "invoice_no", "invoice", "no_faktur", "ref", "referensi", "nomor_invoice")
	rawBytes, _ := json.Marshal(m)
	return docKind, ParsedItem{
		Kind:         ItemKindDoc,
		Date:         date,
		Description:  desc,
		Counterparty: counterparty,
		Reference:    ref,
		Amount:       abs64(amt),
		TaxAmount:    tax,
		Direction:    direction,
		Raw:          string(rawBytes),
	}, nil
}
