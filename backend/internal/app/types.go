package app

import (
	"encoding/json"

	"kenshi/internal/agent"
	"kenshi/internal/ledger"
)

// CashAccount represents a registered cash or bank account created during onboarding.
type CashAccount struct {
	ID             int64  `json:"id"`
	Name           string `json:"name"`
	Kind           string `json:"kind"` // cash | bank
	AccountCode    string `json:"account_code"`
	Last4          string `json:"last4,omitempty"`
	OpeningBalance int64  `json:"opening_balance"`
	Active         bool   `json:"active"`
	CreatedAt      string `json:"created_at,omitempty"`
}

// Company is the single tenant profile and its agent settings.
type Company struct {
	Name                string        `json:"name"`
	Currency            string        `json:"currency"`
	ApprovalLimit       int64         `json:"approval_limit"`
	AutoPostConfidence  float64       `json:"auto_post_confidence"`
	PKP                 bool          `json:"pkp"`
	CreatedAt           string        `json:"created_at,omitempty"`
	OnboardingCompleted bool          `json:"onboarding_completed,omitempty"`
	CashAccounts        []CashAccount `json:"cash_accounts,omitempty"`
}

// CompanyPatch updates editable company settings.
type CompanyPatch struct {
	Name               *string  `json:"name"`
	PKP                *bool    `json:"pkp"`
	ApprovalLimit      *int64   `json:"approval_limit"`
	AutoPostConfidence *float64 `json:"auto_post_confidence"`
}

// CashAccountPatch updates an existing cash or bank account.
type CashAccountPatch struct {
	Name   *string `json:"name"`
	Last4  *string `json:"last4"`
	Active *bool   `json:"active"`
}

// CreateAccountRequest adds a custom chart-of-accounts entry.
type CreateAccountRequest struct {
	Code string `json:"code"`
	Name string `json:"name"`
	Type string `json:"type"`
}

// ManualIntentRequest creates a guided, intent-first draft journal (never auto-posted).
type ManualIntentRequest struct {
	Intent              string `json:"intent"`                // out | in | transfer
	Date                string `json:"date"`                  // YYYY-MM-DD
	Amount              int64  `json:"amount"`                // positive integer rupiah
	FromAccountCode     string `json:"from_account_code"`     // required for out & transfer
	ToAccountCode       string `json:"to_account_code"`       // required for in & transfer
	CategoryAccountCode string `json:"category_account_code"` // required for out & in
	Description         string `json:"description"`
	Counterparty        string `json:"counterparty,omitempty"`
	InterestAmount      int64  `json:"interest_amount,omitempty"` // optional loan interest split (Dr 6-8000)
}

// UpdateDraftRequest edits a draft journal before approval.
type UpdateDraftRequest struct {
	Date        string        `json:"date"`
	Description string        `json:"description"`
	Lines       []ledger.Line `json:"lines"`
}

// BatchApproveRequest approves all open drafts above a confidence threshold.
type BatchApproveRequest struct {
	MinConfidence float64 `json:"min_confidence"`
}

// BatchApproveResult summarizes what BatchApproveDrafts approved and skipped.
type BatchApproveResult struct {
	ApprovedCount int      `json:"approved_count"`
	ApprovedIDs   []string `json:"approved_ids"`
	SkippedCount  int      `json:"skipped_count"`
	SkippedIDs    []string `json:"skipped_ids"`
}

// CashAccountBalance pairs a registered cash/bank account with its posted ledger balance.
type CashAccountBalance struct {
	AccountCode string `json:"account_code"`
	Name        string `json:"name"`
	Kind        string `json:"kind"` // cash | bank
	Last4       string `json:"last4,omitempty"`
	Balance     int64  `json:"balance"`
}

// ReconciliationItem is one parsed bank statement line paired with its ledger match state.
type ReconciliationItem struct {
	SourceItemID int64  `json:"source_item_id"`
	DocumentID   string `json:"document_id"`
	Date         string `json:"date"`
	Description  string `json:"description"`
	Amount       int64  `json:"amount"`
	Direction    string `json:"direction"`
	Reference    string `json:"reference,omitempty"`
	MatchStatus  string `json:"match_status"` // matched | bank | unmatched
	JournalID    string `json:"journal_id,omitempty"`
	JournalState string `json:"journal_status,omitempty"`
}

// ReconciliationView summarizes bank statement reconciliation against posted/draft journals.
type ReconciliationView struct {
	TotalCount     int                  `json:"total_count"`
	MatchedCount   int                  `json:"matched_count"`
	UnmatchedCount int                  `json:"unmatched_count"`
	UnmatchedTotal int64                `json:"unmatched_total"`
	Items          []ReconciliationItem `json:"items"`
}

// ManualRequirementsResponse returns deterministic supporting document requirements and tax memos.
type ManualRequirementsResponse struct {
	Intent       string              `json:"intent"`
	AccountCode  string              `json:"account_code"`
	Amount       int64               `json:"amount"`
	PKP          bool                `json:"pkp"`
	RequiredDocs []agent.RequiredDoc `json:"required_docs"`
	TaxMemos     []string            `json:"tax_memos"`
}

// ManualJournalRequest creates a balanced double-entry journal directly (for opening
// AR/AP/inventory/loans/fixed assets or adjusting entries).
type ManualJournalRequest struct {
	Date        string        `json:"date"`
	Description string        `json:"description"`
	Lines       []ledger.Line `json:"lines"`
	Post        *bool         `json:"post"` // defaults to true
}

// Document is a file that entered the AI Box.
type Document struct {
	ID             string `json:"id"`
	Kind           string `json:"kind"`
	Filename       string `json:"filename"`
	UploadedAt     string `json:"uploaded_at"`
	ItemCount      int    `json:"item_count"`
	ArtifactURL    string `json:"artifact_url,omitempty"`
	ArtifactMime   string `json:"artifact_mime,omitempty"`
	ArtifactSHA256 string `json:"artifact_sha256,omitempty"`
}

// SourceItem is one parsed row from a document (a bank line or a supporting
// invoice/receipt).
type SourceItem struct {
	ID           int64  `json:"id"`
	DocumentID   string `json:"document_id"`
	Filename     string `json:"filename,omitempty"`
	DocumentKind string `json:"document_kind,omitempty"`
	Kind         string `json:"kind"` // bank | doc
	Date         string `json:"date"`
	Description  string `json:"description"`
	Counterparty string `json:"counterparty,omitempty"`
	Reference    string `json:"reference,omitempty"`
	Amount       int64  `json:"amount"`
	TaxAmount    int64  `json:"tax_amount,omitempty"`
	Direction    string `json:"direction"` // in (money in) | out (money out)
	Raw          string `json:"raw"`
	Processed    bool   `json:"processed"`
	MatchStatus  string `json:"match_status,omitempty"`
	JournalID    string `json:"journal_id,omitempty"`
}

// IngestResult is returned by IngestDocument.
type IngestResult struct {
	Document Document     `json:"document"`
	Items    []SourceItem `json:"items"`
}

// RunResult summarises one agent run.
type RunResult struct {
	Processed       int      `json:"processed_items"`
	DraftsCreated   int      `json:"drafts_created"`
	AutoPosted      int      `json:"auto_posted"`
	PendingApproval int      `json:"pending_approval"`
	Matched         int      `json:"matched"`
	JournalIDs      []string `json:"journal_ids"`
}

// JournalSource cites the document a journal was derived from.
type JournalSource struct {
	DocumentID     string `json:"document_id"`
	Filename       string `json:"filename,omitempty"`
	Quote          string `json:"quote"`
	ArtifactURL    string `json:"artifact_url,omitempty"`
	ArtifactMime   string `json:"artifact_mime,omitempty"`
	ArtifactSHA256 string `json:"artifact_sha256,omitempty"`
}

// Journal is a double-entry entry with its provenance and audit metadata.
type Journal struct {
	ID               string              `json:"id"`
	Seq              int                 `json:"seq"`
	Date             string              `json:"date"`
	Description      string              `json:"description"`
	Status           string              `json:"status"` // draft | posted | rejected | reversed
	Confidence       float64             `json:"confidence"`
	Reasoning        string              `json:"reasoning,omitempty"`
	AutoPosted       bool                `json:"auto_posted"`
	SourceItemID     *int64              `json:"source_item_id,omitempty"`
	CreatedAt        string              `json:"created_at"`
	PostedAt         *string             `json:"posted_at,omitempty"`
	RejectedAt       *string             `json:"rejected_at,omitempty"`
	RejectReason     string              `json:"reject_reason,omitempty"`
	ReverseOf        *string             `json:"reverse_of,omitempty"`
	ReversedBy       *string             `json:"reversed_by,omitempty"`
	CanReverse       bool                `json:"can_reverse"`
	ReversibleTill   *string             `json:"reversible_until,omitempty"`
	Amount           int64               `json:"amount"`
	EntryMode        string              `json:"entry_mode,omitempty"` // agent | manual
	Intent           string              `json:"intent,omitempty"`     // out | in | transfer
	RequiredDocs     []agent.RequiredDoc `json:"required_docs,omitempty"`
	TaxMemos         []string            `json:"tax_memos,omitempty"`
	AttachedDocTypes []string            `json:"attached_doc_types,omitempty"`
	MissingDocs      []agent.RequiredDoc `json:"missing_docs,omitempty"`
	HasEvidence      bool                `json:"has_evidence,omitempty"`
	Lines            []ledger.Line       `json:"lines"`
	Sources          []JournalSource     `json:"sources"`
}

// AuditEvent is one entry of the immutable audit trail.
type AuditEvent struct {
	ID       int64  `json:"id"`
	At       string `json:"at"`
	Actor    string `json:"actor"`
	Action   string `json:"action"`
	Entity   string `json:"entity"`
	EntityID string `json:"entity_id"`
	Summary  string `json:"summary"`
	Detail   any    `json:"detail,omitempty"`
}

// MonthPL is one month of the income statement, computed from posted ledger
// lines (reversal entries net out automatically).
type MonthPL struct {
	Month       string  `json:"month"` // YYYY-MM
	Label       string  `json:"label"` // Okt 2026
	Revenue     int64   `json:"revenue"`
	COGS        int64   `json:"cogs"`
	Opex        int64   `json:"opex"`
	GrossProfit int64   `json:"gross_profit"`
	NetProfit   int64   `json:"net_profit"`
	GrossMargin float64 `json:"gross_margin"`
	NetMargin   float64 `json:"net_margin"`
}

// DayPL is one calendar day's income statement roll-up from posted ledger
// lines (reversals net out automatically).
type DayPL struct {
	Date      string `json:"date"` // YYYY-MM-DD
	Day       int    `json:"day"`  // 1..31
	Revenue   int64  `json:"revenue"`
	COGS      int64  `json:"cogs"`
	Opex      int64  `json:"opex"`
	NetProfit int64  `json:"net_profit"`
}

// TrialBalanceRow is one account's movement across the posted ledger.
type TrialBalanceRow struct {
	Code    string `json:"code"`
	Name    string `json:"name"`
	Type    string `json:"type"`
	Debit   int64  `json:"debit"`
	Credit  int64  `json:"credit"`
	Balance int64  `json:"balance"` // debit - credit (signed)
}

// TrialBalance is the full trial balance.
type TrialBalance struct {
	Rows        []TrialBalanceRow `json:"rows"`
	TotalDebit  int64             `json:"total_debit"`
	TotalCredit int64             `json:"total_credit"`
	Balanced    bool              `json:"balanced"`
}

// LedgerRow is one posted ledger line with its journal context.
type LedgerRow struct {
	ID          int64  `json:"id"`
	JournalID   string `json:"journal_id"`
	Date        string `json:"date"`
	Description string `json:"description"`
	AccountCode string `json:"account_code"`
	AccountName string `json:"account_name"`
	Debit       int64  `json:"debit"`
	Credit      int64  `json:"credit"`
	PostedAt    string `json:"posted_at"`
}

// AnswerSource is a journal citation in an Ask answer.
type AnswerSource struct {
	JournalID string `json:"journal_id"`
	Label     string `json:"label"`
	Amount    int64  `json:"amount"`
}

// AskAction is a deep-link action attached to an answer.
type AskAction struct {
	Label string `json:"label"`
	Href  string `json:"href"`
}

// AskContext is the optional, whitelisted screen context sent with a question.
type AskContext struct {
	Route      string `json:"route,omitempty"`
	RouteLabel string `json:"route_label,omitempty"`
	Tab        string `json:"tab,omitempty"`
	Month      string `json:"month,omitempty"`
	JournalID  string `json:"journal_id,omitempty"`
	DraftID    string `json:"draft_id,omitempty"`
}

// AskResult is the agent's grounded answer to a business question.
type AskResult struct {
	Question   string         `json:"question"`
	Intent     string         `json:"intent"`
	Answer     string         `json:"answer"`
	Sources    []AnswerSource `json:"sources"`
	ScopeLabel string         `json:"scope_label"`
	Actions    []AskAction    `json:"actions"`
}

// Metrics are the headline numbers on the overview page.
type Metrics struct {
	BankBalance       int64   `json:"bank_balance"`
	CashBalance       int64   `json:"cash_balance"`
	LatestMonth       string  `json:"latest_month"`
	LatestLabel       string  `json:"latest_label"`
	RevenueLatest     int64   `json:"revenue_latest"`
	RevenuePrevious   int64   `json:"revenue_previous"`
	RevenueChangePct  float64 `json:"revenue_change_pct"`
	NetProfitLatest   int64   `json:"net_profit_latest"`
	GrossMarginLatest float64 `json:"gross_margin_latest"`
	GrossMarginPrior  float64 `json:"gross_margin_prior"`
	MarginDeltaPts    float64 `json:"margin_delta_pts"`
}

// Overview is the dashboard payload.
type Overview struct {
	Company          Company              `json:"company"`
	Metrics          Metrics              `json:"metrics"`
	Months           []MonthPL            `json:"months"`
	DailyMonth       string               `json:"daily_month"`
	DailyPL          []DayPL              `json:"daily_pl"`
	CashBalances     []CashAccountBalance `json:"cash_balances"`
	Pending          []Journal            `json:"pending"`
	RecentAudit      []AuditEvent         `json:"recent_audit"`
	Documents        int                  `json:"documents"`
	Journals         int                  `json:"journals"`
	Posted           int                  `json:"posted"`
	Reversed         int                  `json:"reversed"`
	PendingCount     int                  `json:"pending_count"`
	UnprocessedItems int                  `json:"unprocessed_items"`
	NeedsOnboarding  bool                 `json:"needs_onboarding"`
}

// SeedSummary describes what SeedDemo produced.
type SeedSummary struct {
	Documents int `json:"documents"`
	Journals  int `json:"journals"`
	Pending   int `json:"pending"`
	Posted    int `json:"posted"`
	Reversed  int `json:"reversed"`
}

func detailJSON(s string) any {
	if s == "" || s == "{}" {
		return nil
	}
	var v any
	if err := json.Unmarshal([]byte(s), &v); err != nil {
		return s
	}
	return v
}
