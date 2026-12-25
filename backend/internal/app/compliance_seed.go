package app

import (
	"fmt"
	"time"
)

// Default compliance period and transition date follow the Go demo seed
// (October–November 2026). The browser mock has a wider June–November seed but
// uses the same engine and contracts.
const (
	CompliancePeriodKey   = "2026-11"
	CompliancePeriodLabel = "Okt–Nov 2026"
	CompliancePeriodStart = "2026-10-01"
	CompliancePeriodEnd   = "2026-11-30"
	ComplianceTransition  = "2026-10-01"
)

var (
	complianceFrameworks = []string{"SAK_EP", "SAK_EMKM"}
	frameworkLabels      = map[string]string{"SAK_EP": "SAK EP", "SAK_EMKM": "SAK EMKM"}
	purposeLabels        = map[string]string{
		"bank":     "Pembiayaan bank",
		"investor": "Investor / mitra",
		"internal": "Internal / manajemen",
		"tax":      "Pelaporan pajak",
	}
)

func strPtr(s string) *string { return &s }

func newFrameworks() []string { return append([]string(nil), complianceFrameworks...) }

func monthPeriod(t time.Time) CompliancePeriod {
	y, m, _ := t.Date()
	start := time.Date(y, m, 1, 0, 0, 0, 0, time.UTC)
	end := time.Date(y, m+1, 0, 0, 0, 0, 0, time.UTC)
	key := start.Format("2006-01")
	return CompliancePeriod{
		Key:    key,
		Label:  MonthLabel(key),
		Start:  start.Format("2006-01-02"),
		End:    end.Format("2006-01-02"),
		Status: "open",
	}
}

func blankComplianceState(now time.Time) complianceState {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	return complianceState{
		Profile: complianceProfileState{
			Framework:         "SAK_EMKM",
			Purpose:           "internal",
			YearEnd:           "12-31",
			FirstTimeAdoption: false,
			TransitionDate:    now.Format("2006-01-02"),
			Preparer:          "Pemilik",
			Approver:          "Pemilik",
		},
		Period:          monthPeriod(now),
		Policies:        defaultPolicies(),
		Disclosures:     blankDisclosures(),
		TransitionSteps: blankTransitionSteps(),
	}
}

func blankDisclosures() []Disclosure {
	return []Disclosure{
		{
			ID: "dasar-penyusunan", Ref: "C-01", Section: "Kebijakan & dasar penyajian",
			Title:       "Dasar penyusunan laporan keuangan",
			Requirement: "Ungkapkan kerangka standar, dasar pengukuran, asumsi kelangsungan usaha, dan status audit.",
			AppliesTo:   newFrameworks(), Status: "needs_human", Origin: "template", Facts: []string{},
		},
		{
			ID: "kebijakan-akuntansi", Ref: "C-02", Section: "Kebijakan & dasar penyajian",
			Title:       "Kebijakan akuntansi signifikan",
			Requirement: "Ungkapkan kebijakan akuntansi signifikan yang dipilih manajemen dan diterapkan secara konsisten.",
			AppliesTo:   newFrameworks(), Status: "needs_human", Origin: "template", Facts: []string{},
		},
		{
			ID: "kas-setara-kas", Ref: "C-03", Section: "Catatan posisi keuangan",
			Title:       "Kas dan setara kas",
			Requirement: "Ungkapkan komponen kas dan setara kas serta saldo yang dibatasi penggunaannya.",
			AppliesTo:   newFrameworks(), Status: "needs_human", Origin: "ledger", Facts: []string{},
		},
		{
			ID: "pendapatan", Ref: "C-04", Section: "Catatan laba rugi",
			Title:       "Pengakuan pendapatan",
			Requirement: "Ungkapkan kebijakan pengakuan pendapatan dan jumlah pendapatan yang diakui selama periode.",
			AppliesTo:   newFrameworks(), Status: "needs_human", Origin: "ledger", Facts: []string{},
		},
		{
			ID: "pihak-berelasi", Ref: "C-05", Section: "Pengungkapan lain",
			Title:       "Pihak berelasi",
			Requirement: "Ungkapkan hubungan, transaksi, dan saldo dengan pihak berelasi yang signifikan.",
			AppliesTo:   newFrameworks(), Status: "needs_human", Origin: "template", Facts: []string{},
		},
		{
			ID: "peristiwa-setelah-periode", Ref: "C-06", Section: "Pengungkapan lain",
			Title:       "Peristiwa setelah periode pelaporan",
			Requirement: "Ungkapkan peristiwa setelah tanggal pelaporan yang memerlukan penyesuaian atau pengungkapan.",
			AppliesTo:   []string{"SAK_EP"}, Status: "needs_human", Origin: "template", Facts: []string{},
		},
	}
}

func blankTransitionSteps() []TransitionStep {
	return []TransitionStep{
		{
			ID: "profil-standar", Order: 1, Title: "Profil & standar ditetapkan",
			Body:   "Pilih kerangka akuntansi, tujuan pelaporan, akhir tahun buku, dan penanggung jawab laporan.",
			Status: "active",
		},
		{
			ID: "tanggal-transisi", Order: 2, Title: "Tanggal transisi ditetapkan",
			Body:   "Tetapkan tanggal awal periode komparatif pertama saat standar baru mulai diterapkan.",
			Status: "todo",
		},
		{
			ID: "posisi-keuangan-awal", Order: 3, Title: "Laporan posisi keuangan awal disusun",
			Body:   "Susun laporan posisi keuangan pada tanggal transisi dan pastikan aset sama dengan liabilitas ditambah ekuitas.",
			Status: "todo",
		},
		{
			ID: "kebijakan-akuntansi", Order: 4, Title: "Kebijakan akuntansi diselaraskan",
			Body:   "Pilih kebijakan yang sesuai, catat di register kebijakan, lalu konfirmasi catatan kebijakan akuntansi.",
			Status: "todo",
		},
		{
			ID: "rekonsiliasi-ekuitas", Order: 5, Title: "Rekonsiliasi ekuitas disusun",
			Body:   "Rekonsiliasi ekuitas pada tanggal transisi dan penjelasan penyesuaian dari kerangka sebelumnya.",
			Status: "todo",
		},
		{
			ID: "persetujuan-penyusun", Order: 6, Title: "Persetujuan penyusun & penanggung jawab",
			Body:   "Minta persetujuan penyusun dan penanggung jawab sebelum laporan diterbitkan.",
			Status: "todo",
		},
	}
}

func defaultComplianceState() complianceState {
	return complianceState{
		Profile: complianceProfileState{
			Framework:         "SAK_EP",
			Purpose:           "bank",
			YearEnd:           "12-31",
			FirstTimeAdoption: true,
			TransitionDate:    ComplianceTransition,
			Preparer:          "Pemilik",
			Approver:          "Pemilik",
		},
		Period: CompliancePeriod{
			Key:    CompliancePeriodKey,
			Label:  CompliancePeriodLabel,
			Start:  CompliancePeriodStart,
			End:    CompliancePeriodEnd,
			Status: "open",
		},
		Policies:        defaultPolicies(),
		Disclosures:     defaultDisclosures(),
		TransitionSteps: defaultTransitionSteps(),
	}
}

func defaultPolicies() []AccountingPolicy {
	return []AccountingPolicy{
		{
			ID:          "inventory",
			Area:        "Persediaan",
			Title:       "Kebijakan persediaan",
			StandardRef: "SAK EP · Persediaan",
			Options: []PolicyOption{
				{Value: "weighted_average", Label: "Rata-rata tertimbang", Summary: "Biaya persediaan dihitung dengan rata-rata tertimbang biaya perolehan; cocok untuk bahan baku dengan harga berubah (biji kopi, susu)."},
				{Value: "fifo", Label: "FIFO", Summary: "Bahan yang paling awal dibeli dihabiskan lebih dulu; persediaan akhir dinilai dengan harga perolehan terbaru."},
			},
			Value:             "weighted_average",
			AppliesTo:         newFrameworks(),
			AffectsDisclosure: true,
		},
		{
			ID:          "depreciation",
			Area:        "Aset tetap",
			Title:       "Kebijakan penyusutan",
			StandardRef: "SAK EP · Aset tetap",
			Options: []PolicyOption{
				{Value: "straight_line", Label: "Garis lurus", Summary: "Beban penyusutan dibagi rata selama masa manfaat ekonomis aset."},
				{Value: "declining_balance", Label: "Saldo menurun", Summary: "Beban penyusutan lebih besar di awal masa manfaat; sesuai untuk peralatan yang cepat menurun nilai."},
			},
			Value:             "straight_line",
			AppliesTo:         newFrameworks(),
			AffectsDisclosure: true,
		},
		{
			ID:          "revenue",
			Area:        "Pendapatan",
			Title:       "Pengakuan pendapatan",
			StandardRef: "SAK EP · Pendapatan",
			Options: []PolicyOption{
				{Value: "delivery_point", Label: "Saat penyerahan barang/jasa", Summary: "Kontrol barang atau jasa berpindah ke pelanggan pada saat penyerahan; pendapatan diakui saat itu."},
				{Value: "over_time", Label: "Selama jasa berjalan", Summary: "Untuk jasa yang diberikan bertahap, pendapatan diakui secara proporsional selama periode pelaksanaan."},
			},
			Value:             "delivery_point",
			AppliesTo:         newFrameworks(),
			AffectsDisclosure: true,
		},
		{
			ID:          "borrowing_costs",
			Area:        "Biaya pinjaman",
			Title:       "Perlakuan biaya pinjaman",
			StandardRef: "SAK EP · Biaya pinjaman",
			Options: []PolicyOption{
				{Value: "expensed", Label: "Dibebankan saat terjadi", Summary: "Seluruh biaya pinjaman diakui sebagai beban pada periode terjadinya."},
				{Value: "capitalized", Label: "Dikapitalisasi", Summary: "Biaya pinjaman yang dapat diatribusikan ke aset memenuhi syarat ditambahkan ke biaya perolehan aset tersebut."},
			},
			Value:             "expensed",
			AppliesTo:         newFrameworks(),
			AffectsDisclosure: true,
		},
		{
			ID:          "tax_regime",
			Area:        "Pajak penghasilan",
			Title:       "Regime PPh badan",
			StandardRef: "SAK EP · Pajak penghasilan",
			Options: []PolicyOption{
				{Value: "pp23_final", Label: "PPh final UMKM — PP 23/2018", Summary: "PPh final 0,5% dari peredaran bruto untuk UMKM dengan omzet setahun tidak melebihi Rp4,8 miliar; laba tetap disajikan sebelum PPh final."},
				{Value: "badan_31e", Label: "PPh Badan — tarif umum + Pasal 31E", Summary: "Tarif umum 22% dengan pengurangan 50% atas bagian penghasilan kena pajak untuk peredaran bruto sampai Rp4,8 miliar."},
			},
			Value:             "pp23_final",
			AppliesTo:         newFrameworks(),
			AffectsDisclosure: false,
		},
	}
}

func defaultDisclosures() []Disclosure {
	return []Disclosure{
		{
			ID: "dasar-penyusunan", Ref: "C-01", Section: "Kebijakan & dasar penyajian",
			Title:       "Dasar penyusunan laporan keuangan",
			Requirement: "Ungkapkan kerangka standar, dasar pengukuran, asumsi kelangsungan usaha, dan status audit.",
			AppliesTo:   newFrameworks(), Status: "confirmed", Origin: "template", Facts: []string{},
			Text: strPtr(""), ConfirmedAt: strPtr("2026-11-30T15:00:00.000Z"), ConfirmedBy: strPtr("Pemilik"),
		},
		{
			ID: "kebijakan-akuntansi", Ref: "C-02", Section: "Kebijakan & dasar penyajian",
			Title:       "Kebijakan akuntansi signifikan",
			Requirement: "Ungkapkan kebijakan akuntansi signifikan yang dipilih manajemen dan diterapkan secara konsisten.",
			AppliesTo:   newFrameworks(), Status: "needs_human", Origin: "template", Facts: []string{},
		},
		{
			ID: "kas-setara-kas", Ref: "C-03", Section: "Catatan posisi keuangan",
			Title:       "Kas dan setara kas",
			Requirement: "Ungkapkan komponen kas dan setara kas serta saldo yang dibatasi penggunaannya.",
			AppliesTo:   newFrameworks(), Status: "confirmed", Origin: "ledger", Facts: []string{},
			Text: strPtr(""), ConfirmedAt: strPtr("2026-11-30T15:05:00.000Z"), ConfirmedBy: strPtr("Pemilik"),
		},
		{
			ID: "pendapatan", Ref: "C-04", Section: "Catatan laba rugi",
			Title:       "Pengakuan pendapatan",
			Requirement: "Ungkapkan kebijakan pengakuan pendapatan dan jumlah pendapatan yang diakui selama periode.",
			AppliesTo:   newFrameworks(), Status: "confirmed", Origin: "ledger", Facts: []string{},
			Text: strPtr(""), ConfirmedAt: strPtr("2026-11-30T15:08:00.000Z"), ConfirmedBy: strPtr("Pemilik"),
		},
		{
			ID: "pihak-berelasi", Ref: "C-05", Section: "Pengungkapan lain",
			Title:       "Pihak berelasi",
			Requirement: "Ungkapkan hubungan, transaksi, dan saldo dengan pihak berelasi yang signifikan.",
			AppliesTo:   newFrameworks(), Status: "needs_human", Origin: "template", Facts: []string{},
		},
		{
			ID: "peristiwa-setelah-periode", Ref: "C-06", Section: "Pengungkapan lain",
			Title:       "Peristiwa setelah periode pelaporan",
			Requirement: "Ungkapkan peristiwa setelah tanggal pelaporan yang memerlukan penyesuaian atau pengungkapan.",
			AppliesTo:   []string{"SAK_EP"}, Status: "confirmed", Origin: "template",
			Facts:       []string{"Representasi manajemen tersedia", "Tidak ada litigasi atau komitmen baru yang dilaporkan"},
			Text:        strPtr("Tidak terdapat peristiwa setelah tanggal pelaporan yang memerlukan penyesuaian atau pengungkapan tambahan berdasarkan informasi yang tersedia hingga tanggal penyusunan laporan ini."),
			ConfirmedAt: strPtr("2026-11-30T15:10:00.000Z"), ConfirmedBy: strPtr("Pemilik"),
		},
	}
}

func defaultTransitionSteps() []TransitionStep {
	return []TransitionStep{
		{
			ID: "profil-standar", Order: 1, Title: "Profil & standar ditetapkan",
			Body:   "Pilih SAK EP, tujuan pelaporan (pembiayaan bank), dan penanggung jawab laporan.",
			Status: "done", Evidence: "SAK EP · Pembiayaan bank · penyusun & penanggung jawab: Pemilik",
			UpdatedAt: "2026-06-01T09:00:00.000Z",
		},
		{
			ID: "tanggal-transisi", Order: 2, Title: "Tanggal transisi ditetapkan",
			Body:   "Tetapkan tanggal awal periode komparatif pertama saat SAK EP mulai diterapkan (laporan posisi keuangan awal).",
			Status: "done", Evidence: "Tanggal transisi " + FormatDateID(ComplianceTransition),
			UpdatedAt: "2026-06-01T09:05:00.000Z",
		},
		{
			ID: "posisi-keuangan-awal", Order: 3, Title: "Laporan posisi keuangan awal disusun",
			Body:   "Susun laporan posisi keuangan pada tanggal transisi dan pastikan aset sama dengan liabilitas ditambah ekuitas.",
			Status: "done", Evidence: fmt.Sprintf("Aset %s = Modal pemilik %s · liabilitas %s",
				FormatIDR(45_000_000), FormatIDR(45_000_000), FormatIDR(0)),
			UpdatedAt: "2026-06-01T11:30:00.000Z",
		},
		{
			ID: "kebijakan-akuntansi", Order: 4, Title: "Kebijakan akuntansi diselaraskan",
			Body:   "Pilih kebijakan yang sesuai SAK EP, catat di register kebijakan, lalu konfirmasi catatan kebijakan akuntansi.",
			Status: "active", Evidence: "5 kebijakan dipilih · catatan C-02 perlu dikonfirmasi",
		},
		{
			ID: "rekonsiliasi-ekuitas", Order: 5, Title: "Rekonsiliasi ekuitas disusun",
			Body:   "Rekonsiliasi ekuitas pada tanggal transisi dan penjelasan penyesuaian dari kerangka sebelumnya.",
			Status: "todo",
		},
		{
			ID: "persetujuan-penyusun", Order: 6, Title: "Persetujuan penyusun & penanggung jawab",
			Body:   "Minta persetujuan penyusun dan penanggung jawab sebelum laporan diterbitkan.",
			Status: "todo",
		},
	}
}
