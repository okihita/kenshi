package agent

import (
	"testing"

	"kenshi/internal/ledger"
)

func TestClassifyOutgoing(t *testing.T) {
	cases := []struct {
		text    string
		account string
		minConf float64
	}{
		{"SEWA RUKO JL BRAGA NOV", "6-1000", 0.95},
		{"GAJI KARYAWAN NOV", "6-2000", 0.95},
		{"TOKEN LISTRIK PLN", "6-3000", 0.9},
		{"INTERNET INDIHOME", "6-3000", 0.9},
		{"IKLAN META ADS NOV", "6-4000", 0.9},
		{"PENGIRIMAN KURIR NOV", "6-5000", 0.88},
		{"GRABEXPRESS PENGIRIMAN NOV", "6-5000", 0.88},
		{"PEMBELIAN KEMASAN CV KEMAS NUSANTARA", "6-6000", 0.9},
		{"TRANSFER KE UD BIJI KOPI GAYO 1127", "5-1000", 0.9},
		{"PEMBELIAN SUSU CV SUSU SEGAR LEMBANG", "5-1000", 0.9},
		{"BIAYA ADMIN BANK", "6-8000", 0.88},
		{"PEMBAYARAN PAJAK PPN NOV", "6-8100", 0.88},
		{"TRANSFER KE ANDI 0921", "6-9000", 0.4}, // ambiguous → low confidence, needs review
	}
	for _, tc := range cases {
		got := Classify("out", tc.text)
		if got.AccountCode != tc.account {
			t.Errorf("Classify(out, %q) = %s (%s), want %s", tc.text, got.AccountCode, got.Label, tc.account)
		}
		if got.Confidence < tc.minConf {
			t.Errorf("Classify(out, %q) confidence %.2f < %.2f", tc.text, got.Confidence, tc.minConf)
		}
	}
}

func TestClassifyIncoming(t *testing.T) {
	cases := []struct {
		text    string
		account string
	}{
		{"SETTLEMENT GOFOOD 0110", "4-1000"},
		{"PEMBAYARAN QRIS 0209", "4-1000"},
		{"PENJUALAN TUNAI", "4-1000"},
		{"TRANSFER MASUK DARI PT KOPI KANTOR", "4-1000"},
		{"BUNGA JASA GIRO", "4-9000"},
		{"BIAYA UNKNOWN IN", "4-9000"},
	}
	for _, tc := range cases {
		got := Classify("in", tc.text)
		if got.AccountCode != tc.account {
			t.Errorf("Classify(in, %q) = %s, want %s", tc.text, got.AccountCode, tc.account)
		}
	}
}

func TestClassifyAmbiguousIsLowConfidence(t *testing.T) {
	got := Classify("out", "TRANSFER KE ANDI 0921")
	if got.Confidence >= 0.8 {
		t.Fatalf("ambiguous transaction should have low confidence, got %.2f", got.Confidence)
	}
	if got.AccountCode != "6-9000" {
		t.Fatalf("fallback account = %s", got.AccountCode)
	}
	if got.Reasoning == "" || got.Label == "" {
		t.Fatalf("suggestion must explain itself: %+v", got)
	}
}

func TestValidForDirection(t *testing.T) {
	if !ValidForDirection("5-1000", "out") || !ValidForDirection("1-1100", "out") {
		t.Fatal("expense/asset should be valid for out")
	}
	if !ValidForDirection("4-1000", "in") || !ValidForDirection("2-1000", "in") {
		t.Fatal("revenue/liability should be valid for in")
	}
	if ValidForDirection("4-1000", "out") || ValidForDirection("6-1000", "in") || ValidForDirection("9-9999", "in") {
		t.Fatal("mismatched or unknown accounts must be rejected")
	}
}

// TestClassificationEval is a small labelled evaluation set — our "evals" for
// the categoriser. It guards rule changes: accuracy must stay >= 90%.
func TestClassificationEval(t *testing.T) {
	type sample struct {
		direction string
		text      string
		want      string
	}
	samples := []sample{
		{"out", "SEWA RUKO JL BRAGA OKT", "6-1000"},
		{"out", "GAJI KARYAWAN NOV", "6-2000"},
		{"out", "TOKEN LISTRIK PLN", "6-3000"},
		{"out", "INTERNET INDIHOME NOV", "6-3000"},
		{"out", "IKLAN INSTAGRAM ADS", "6-4000"},
		{"out", "KURIR PENGIRIMAN PAKET", "6-5000"},
		{"out", "PEMBELIAN KEMASAN CUP", "6-6000"},
		{"out", "SERVIS MESIN ESPRESSO", "6-7000"},
		{"out", "BIAYA ADMIN BANK", "6-8000"},
		{"out", "PEMBAYARAN PAJAK PPN", "6-8100"},
		{"out", "PEMBELIAN BIJI KOPI GAYO", "5-1000"},
		{"out", "PEMBELIAN SUSU SEGAR", "5-1000"},
		{"in", "SETTLEMENT GOFOD 0110", "4-1000"},
		{"in", "PEMBAYARAN QRIS", "4-1000"},
		{"in", "TRANSFER MASUK DARI PT KOPI KANTOR", "4-1000"},
		{"in", "PENJUALAN TUNAI HARIAN", "4-1000"},
		{"in", "BUNGA JASA GIRO", "4-9000"},
		{"in", "REFUND SHOPEE ORDER 8821", "4-9000"},
		{"in", "CASHBACK TOKOPEDIA", "4-9000"},
		{"out", "AWS CLOUD HOSTING DES", "6-9100"},
		{"out", "IURAN KAWASAN INDUSTRI", "6-9000"},
		{"out", "JASA NOTARIS AKTA", "6-9200"},
	}
	correct := 0
	for _, s := range samples {
		if Classify(s.direction, s.text).AccountCode == s.want {
			correct++
		} else {
			t.Logf("MISS: %s %q → %s (want %s)", s.direction, s.text, Classify(s.direction, s.text).AccountCode, s.want)
		}
	}
	acc := float64(correct) / float64(len(samples))
	t.Logf("classification eval accuracy: %.1f%% (%d/%d)", acc*100, correct, len(samples))
	if acc < 0.90 {
		t.Fatalf("accuracy %.1f%% below 90%% threshold", acc*100)
	}
}

func TestClassifyShippingFees(t *testing.T) {
	for _, text := range []string{"Ongkos kirim", "ongkir jne", "biaya kirim paket"} {
		s := Classify("out", text)
		if s.AccountCode != ledger.AccountTransport {
			t.Fatalf("Classify(%q) = %s, want %s", text, s.AccountCode, ledger.AccountTransport)
		}
		if s.Confidence < 0.85 {
			t.Fatalf("Classify(%q) confidence = %v, want >= 0.85", text, s.Confidence)
		}
	}
}
