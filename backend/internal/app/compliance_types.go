package app

import "kenshi/internal/ledger"

// SAK EP compliance read models. The HTTP layer returns these structs as-is;
// they mirror the TypeScript contracts in frontend/src/lib/api.ts. Decisions
// (profile, policies, disclosures, period, transition) are stored, while every
// figure and validation is derived from posted ledger journals on each read.

type ComplianceProfile struct {
	Framework           string `json:"framework"`
	FrameworkLabel      string `json:"framework_label"`
	Purpose             string `json:"purpose"`
	PurposeLabel        string `json:"purpose_label"`
	YearEnd             string `json:"year_end"`
	YearEndLabel        string `json:"year_end_label"`
	FirstTimeAdoption   bool   `json:"first_time_adoption"`
	TransitionDate      string `json:"transition_date"`
	TransitionDateLabel string `json:"transition_date_label"`
	Preparer            string `json:"preparer"`
	Approver            string `json:"approver"`
	UpdatedAt           string `json:"updated_at,omitempty"`
	UpdatedBy           string `json:"updated_by,omitempty"`
}

type ComplianceProfilePatch struct {
	Framework         *string `json:"framework"`
	Purpose           *string `json:"purpose"`
	YearEnd           *string `json:"year_end"`
	TransitionDate    *string `json:"transition_date"`
	Preparer          *string `json:"preparer"`
	Approver          *string `json:"approver"`
	FirstTimeAdoption *bool   `json:"first_time_adoption"`
}

type CompliancePeriod struct {
	Key      string `json:"key"`
	Label    string `json:"label"`
	Start    string `json:"start"`
	End      string `json:"end"`
	Status   string `json:"status"`
	ClosedAt string `json:"closed_at,omitempty"`
	ClosedBy string `json:"closed_by,omitempty"`
}

type ComplianceCheck struct {
	ID       string `json:"id"`
	Label    string `json:"label"`
	Detail   string `json:"detail"`
	Status   string `json:"status"`
	Blocking bool   `json:"blocking"`
	Area     string `json:"area"`
	Link     string `json:"link,omitempty"`
}

type AttentionItem struct {
	ID       string `json:"id"`
	Label    string `json:"label"`
	Detail   string `json:"detail"`
	Severity string `json:"severity"`
	Href     string `json:"href"`
	CTA      string `json:"cta"`
}

type ComplianceStatusSummary struct {
	ChecksTotal          int  `json:"checks_total"`
	ChecksPass           int  `json:"checks_pass"`
	ChecksWarn           int  `json:"checks_warn"`
	ChecksFail           int  `json:"checks_fail"`
	ChecksTodo           int  `json:"checks_todo"`
	Blockers             int  `json:"blockers"`
	Warnings             int  `json:"warnings"`
	DisclosuresTotal     int  `json:"disclosures_total"`
	DisclosuresConfirmed int  `json:"disclosures_confirmed"`
	DisclosuresPending   int  `json:"disclosures_pending"`
	PoliciesTotal        int  `json:"policies_total"`
	PoliciesReviewed     int  `json:"policies_reviewed"`
	ReadyToClose         bool `json:"ready_to_close"`
	Closed               bool `json:"closed"`
}

type ComplianceOverview struct {
	Profile                 ComplianceProfile       `json:"profile"`
	Period                  CompliancePeriod        `json:"period"`
	ClosedPeriods           []CompliancePeriod      `json:"closed_periods,omitempty"`
	Framework               string                  `json:"framework"`
	FrameworkLabel          string                  `json:"framework_label"`
	Status                  ComplianceStatusSummary `json:"status"`
	Checks                  []ComplianceCheck       `json:"checks"`
	Attention               []AttentionItem         `json:"attention"`
	PendingDisclosureTitles []string                `json:"pending_disclosure_titles"`
}

type StatementLine struct {
	Key              string   `json:"key"`
	Label            string   `json:"label"`
	Amount           int64    `json:"amount"`
	Level            int      `json:"level"`
	Memo             string   `json:"memo,omitempty"`
	Emphasis         string   `json:"emphasis,omitempty"`
	SourceJournalIDs []string `json:"source_journal_ids,omitempty"`
	NoteRef          string   `json:"note_ref,omitempty"`
}

type StatementBlock struct {
	Key   string          `json:"key"`
	Label string          `json:"label"`
	Lines []StatementLine `json:"lines"`
}

type StatementTieOut struct {
	Status string `json:"status"`
	Label  string `json:"label"`
	Detail string `json:"detail"`
}

type Statement struct {
	ID          string           `json:"id"`
	Title       string           `json:"title"`
	StandardRef string           `json:"standard_ref"`
	Basis       string           `json:"basis"`
	Blocks      []StatementBlock `json:"blocks"`
	TieOut      StatementTieOut  `json:"tie_out"`
	Note        string           `json:"note,omitempty"`
}

type StatementValidation struct {
	ID     string `json:"id"`
	Label  string `json:"label"`
	Status string `json:"status"`
	Detail string `json:"detail"`
}

type FinancialStatements struct {
	Framework      string                `json:"framework"`
	FrameworkLabel string                `json:"framework_label"`
	Period         CompliancePeriod      `json:"period"`
	GeneratedAt    string                `json:"generated_at"`
	Status         string                `json:"status"`
	Statements     []Statement           `json:"statements"`
	Validations    []StatementValidation `json:"validations"`
	OmittedNote    string                `json:"omitted_note,omitempty"`
}

type TaxCorrection struct {
	Label  string `json:"label"`
	Amount int64  `json:"amount"`
	Kind   string `json:"kind"`
	Note   string `json:"note,omitempty"`
}

type TaxReconciliation struct {
	Regime         string          `json:"regime"`
	RegimeLabel    string          `json:"regime_label"`
	PolicyID       string          `json:"policy_id"`
	PolicyTitle    string          `json:"policy_title"`
	LabaKomersial  int64           `json:"laba_komersial"`
	Corrections    []TaxCorrection `json:"corrections"`
	PKP            int64           `json:"pkp"`
	Base           int64           `json:"base"`
	BaseLabel      string          `json:"base_label"`
	Rate           float64         `json:"rate"`
	RateLabel      string          `json:"rate_label"`
	TaxDue         int64           `json:"tax_due"`
	TaxLabel       string          `json:"tax_label"`
	EffectiveRate  float64         `json:"effective_rate"`
	Notes          []string        `json:"notes"`
	JournalSources []string        `json:"journal_sources"`
}

type PolicyOption struct {
	Value   string `json:"value"`
	Label   string `json:"label"`
	Summary string `json:"summary"`
}

type AccountingPolicy struct {
	ID                string         `json:"id"`
	Area              string         `json:"area"`
	Title             string         `json:"title"`
	StandardRef       string         `json:"standard_ref"`
	Options           []PolicyOption `json:"options"`
	Value             string         `json:"value"`
	AppliesTo         []string       `json:"applies_to"`
	UpdatedAt         string         `json:"updated_at,omitempty"`
	UpdatedBy         string         `json:"updated_by,omitempty"`
	AffectsDisclosure bool           `json:"affects_disclosure"`
}

type DisclosureAiMeta struct {
	Model         string `json:"model"`
	PromptVersion string `json:"prompt_version"`
	GeneratedAt   string `json:"generated_at"`
	FactCount     int    `json:"fact_count"`
}

type Disclosure struct {
	ID          string            `json:"id"`
	Ref         string            `json:"ref"`
	Section     string            `json:"section"`
	Title       string            `json:"title"`
	Requirement string            `json:"requirement"`
	AppliesTo   []string          `json:"applies_to"`
	Status      string            `json:"status"`
	Origin      string            `json:"origin"`
	Facts       []string          `json:"facts"`
	Draft       *string           `json:"draft,omitempty"`
	Text        *string           `json:"text,omitempty"`
	AiMeta      *DisclosureAiMeta `json:"ai_meta,omitempty"`
	ConfirmedAt *string           `json:"confirmed_at,omitempty"`
	ConfirmedBy *string           `json:"confirmed_by,omitempty"`
	Reason      *string           `json:"reason,omitempty"`
}

type MappingRow struct {
	AccountCode string   `json:"account_code"`
	AccountName string   `json:"account_name"`
	AccountType string   `json:"account_type"`
	Statement   string   `json:"statement"`
	Line        string   `json:"line"`
	NoteRef     string   `json:"note_ref"`
	TaxTag      string   `json:"tax_tag,omitempty"`
	Frameworks  []string `json:"frameworks"`
}

type MappingResponse struct {
	Framework      string       `json:"framework"`
	FrameworkLabel string       `json:"framework_label"`
	Rows           []MappingRow `json:"rows"`
	Note           string       `json:"note"`
}

type TransitionStep struct {
	ID        string `json:"id"`
	Order     int    `json:"order"`
	Title     string `json:"title"`
	Body      string `json:"body"`
	Status    string `json:"status"`
	Evidence  string `json:"evidence,omitempty"`
	UpdatedAt string `json:"updated_at,omitempty"`
}

type ReconciliationLine struct {
	Label  string `json:"label"`
	Amount int64  `json:"amount"`
	Kind   string `json:"kind,omitempty"`
}

type TransitionPlan struct {
	Framework           string               `json:"framework"`
	FrameworkLabel      string               `json:"framework_label"`
	Mode                string               `json:"mode"`
	ModeLabel           string               `json:"mode_label"`
	Status              string               `json:"status"`
	TransitionDate      string               `json:"transition_date"`
	TransitionDateLabel string               `json:"transition_date_label"`
	Steps               []TransitionStep     `json:"steps"`
	Reconciliation      []ReconciliationLine `json:"reconciliation"`
	ReconciliationNote  string               `json:"reconciliation_note"`
	CompletionNote      string               `json:"completion_note"`
}

type DisclosuresResponse struct {
	Framework      string           `json:"framework"`
	FrameworkLabel string           `json:"framework_label"`
	Period         CompliancePeriod `json:"period"`
	Disclosures    []Disclosure     `json:"disclosures"`
}

type PoliciesResponse struct {
	Framework      string             `json:"framework"`
	FrameworkLabel string             `json:"framework_label"`
	Policies       []AccountingPolicy `json:"policies"`
}

type ReportCitation struct {
	Label       string `json:"label"`
	StatementID string `json:"statement_id,omitempty"`
	Detail      string `json:"detail,omitempty"`
	JournalID   string `json:"journal_id,omitempty"`
	Page        string `json:"page,omitempty"`
}

type ReportQuestionResult struct {
	Question   string           `json:"question"`
	Answer     string           `json:"answer"`
	Intent     string           `json:"intent"`
	Citations  []ReportCitation `json:"citations"`
	Disclaimer string           `json:"disclaimer"`
}

// Persisted decision state (one JSON row in compliance_state).
type complianceProfileState struct {
	Framework         string `json:"framework"`
	Purpose           string `json:"purpose"`
	YearEnd           string `json:"year_end"`
	FirstTimeAdoption bool   `json:"first_time_adoption"`
	TransitionDate    string `json:"transition_date"`
	Preparer          string `json:"preparer"`
	Approver          string `json:"approver"`
	UpdatedAt         string `json:"updated_at,omitempty"`
	UpdatedBy         string `json:"updated_by,omitempty"`
}

type complianceState struct {
	Profile         complianceProfileState `json:"profile"`
	Period          CompliancePeriod       `json:"period"`
	ClosedPeriods   []CompliancePeriod     `json:"closed_periods,omitempty"`
	Policies        []AccountingPolicy     `json:"policies"`
	Disclosures     []Disclosure           `json:"disclosures"`
	TransitionSteps []TransitionStep       `json:"transition_steps"`
}

// complianceSnapshot is the posted-ledger input every read model derives from.
type complianceSnapshot struct {
	Journals     []Journal
	Accounts     []ledger.Account
	CashAccounts []CashAccount
	CompanyName  string
}

type complianceAudit struct {
	Actor    string
	Action   string
	Entity   string
	EntityID string
	Summary  string
	Detail   any
}
