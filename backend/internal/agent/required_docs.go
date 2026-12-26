package agent

import "kenshi/internal/ledger"

// RequiredDoc describes one physical supporting document recommended for a manual entry.
type RequiredDoc struct {
	Key   string `json:"key"`
	Label string `json:"label"`
	Hint  string `json:"hint,omitempty"`
}

// DocRequirements separates physical supporting documents from advisory tax reminders
// so advisory tax memos never produce false "missing proof" warnings.
type DocRequirements struct {
	RequiredDocs []RequiredDoc `json:"required_docs"`
	TaxMemos     []string      `json:"tax_memos"`
}

const meteraiThresholdIDR int64 = 5_000_000

// RequiredDocsFor deterministically returns supporting documents and tax advisory
// notes for a guided manual entry (intent: out | in | transfer). Zero LLM calls.
func RequiredDocsFor(intent, accountCode string, amount int64, isPKP bool) DocRequirements {
	docs := []RequiredDoc{}
	memos := []string{}

	switch intent {
	case "transfer":
		docs = append(docs, RequiredDoc{
			Key:   "transfer_proof",
			Label: "Bukti transfer / slip setoran antar rekening",
			Hint:  "Tangkapan layar m-banking atau slip setor tunai yang memuat nominal dan tanggal.",
		})
	case "in":
		switch accountCode {
		case ledger.AccountSales:
			docs = append(docs,
				RequiredDoc{
					Key:   "sales_invoice",
					Label: "Faktur / rekap penjualan",
					Hint:  "Invoice pelanggan, rekap kasir, atau settlement marketplace.",
				},
				RequiredDoc{
					Key:   "payment_proof",
					Label: "Bukti transfer / settlement masuk",
				},
			)
			if isPKP {
				docs = append(docs, RequiredDoc{
					Key:   "efaktur_out",
					Label: "Faktur Pajak Keluaran (e-Faktur)",
					Hint:  "Usaha berstatus PKP: simpan arsip e-Faktur PPN Keluaran.",
				})
			}
		case ledger.AccountReceivable:
			docs = append(docs,
				RequiredDoc{
					Key:   "sales_invoice",
					Label: "Faktur / invoice piutang",
				},
				RequiredDoc{
					Key:   "payment_proof",
					Label: "Bukti pelunasan / transfer masuk",
				},
			)
		case ledger.AccountLoans:
			docs = append(docs,
				RequiredDoc{
					Key:   "loan_agreement",
					Label: "Perjanjian / jadwal pencairan pinjaman",
				},
				RequiredDoc{
					Key:   "transfer_proof",
					Label: "Bukti transfer pencairan masuk",
				},
			)
		case ledger.AccountEquity:
			docs = append(docs, RequiredDoc{
				Key:   "capital_proof",
				Label: "Bukti setoran modal / akta",
			})
		default:
			docs = append(docs, RequiredDoc{
				Key:   "receipt",
				Label: "Bukti penerimaan / kuitansi",
			})
		}
	default: // "out"
		switch accountCode {
		case ledger.AccountRent:
			docs = append(docs,
				RequiredDoc{
					Key:   "rent_agreement",
					Label: "Perjanjian / kuitansi sewa",
					Hint:  "Kontrak sewa ruko/kantor atau kuitansi resmi dari pemilik.",
				},
				RequiredDoc{
					Key:   "payment_proof",
					Label: "Bukti transfer / pembayaran sewa",
				},
			)
			if isPKP {
				docs = append(docs, RequiredDoc{
					Key:   "efaktur_in",
					Label: "Faktur Pajak Masukan (e-Faktur)",
					Hint:  "Usaha berstatus PKP: diperlukan bila pemilik menerbitkan PPN.",
				})
			}
			memos = append(memos, "PPh Final 4(2) 10% berlaku bila menyewa tanah/bangunan di Indonesia (cek status pajak pemilik).")
		case ledger.AccountCOGS, ledger.AccountPackaging, ledger.AccountInventory, ledger.AccountPayable:
			docs = append(docs,
				RequiredDoc{
					Key:   "vendor_invoice",
					Label: "Invoice / faktur vendor",
				},
				RequiredDoc{
					Key:   "payment_proof",
					Label: "Bukti bayar / transfer",
				},
			)
			if isPKP {
				docs = append(docs, RequiredDoc{
					Key:   "efaktur_in",
					Label: "Faktur Pajak Masukan (e-Faktur)",
					Hint:  "Usaha berstatus PKP: diperlukan bila mengkreditkan PPN Masukan.",
				})
			}
		case ledger.AccountSalary:
			docs = append(docs,
				RequiredDoc{
					Key:   "payroll_sheet",
					Label: "Slip gaji / rekap payroll",
				},
				RequiredDoc{
					Key:   "payment_proof",
					Label: "Bukti transfer gaji",
				},
			)
			memos = append(memos, "Cek kewajiban PPh 21 bila penghasilan karyawan melebihi PTKP.")
		case ledger.AccountMarketing, ledger.AccountProfessional:
			docs = append(docs,
				RequiredDoc{
					Key:   "vendor_invoice",
					Label: "Invoice / kuitansi jasa",
				},
				RequiredDoc{
					Key:   "payment_proof",
					Label: "Bukti bayar / transfer",
				},
			)
			if isPKP {
				docs = append(docs, RequiredDoc{
					Key:   "efaktur_in",
					Label: "Faktur Pajak Masukan (e-Faktur)",
				})
			}
			memos = append(memos, "PPh 23 (2%) hanya berlaku untuk jasa dari badan usaha lokal; platform iklan luar negeri memiliki perlakuan berbeda.")
		case ledger.AccountFixedAssets:
			docs = append(docs,
				RequiredDoc{
					Key:   "vendor_invoice",
					Label: "Invoice / akta pembelian aset tetap",
				},
				RequiredDoc{
					Key:   "payment_proof",
					Label: "Bukti bayar / transfer",
				},
			)
			if isPKP {
				docs = append(docs, RequiredDoc{
					Key:   "efaktur_in",
					Label: "Faktur Pajak Masukan (e-Faktur)",
				})
			}
			memos = append(memos, "Catat masa manfaat aset untuk jadwal penyusutan bulanan.")
		case ledger.AccountLoans:
			docs = append(docs,
				RequiredDoc{
					Key:   "payment_proof",
					Label: "Bukti transfer angsuran / pelunasan pinjaman",
				},
				RequiredDoc{
					Key:   "loan_statement",
					Label: "Rincian pokok vs bunga dari kreditur",
				},
			)
			memos = append(memos, "Entri manual tunggal mendebit pokok (2-3000); catat beban bunga terpisah bila ada.")
		case ledger.AccountOwnerDraw:
			docs = append(docs, RequiredDoc{
				Key:   "transfer_proof",
				Label: "Bukti transfer prive / distribusi pemilik",
			})
		case ledger.AccountTax:
			docs = append(docs, RequiredDoc{
				Key:   "tax_receipt",
				Label: "SSP / BPN / bukti bayar pajak (NTPN)",
			})
		default:
			docs = append(docs, RequiredDoc{
				Key:   "receipt",
				Label: "Struk / nota / kuitansi",
			})
			if isPKP && (accountCode == ledger.AccountMaintenance || accountCode == ledger.AccountUtilities || accountCode == ledger.AccountSoftware || accountCode == ledger.AccountTransport) {
				docs = append(docs, RequiredDoc{
					Key:   "efaktur_in",
					Label: "Faktur Pajak Masukan (e-Faktur)",
				})
			}
		}
	}

	if amount > meteraiThresholdIDR {
		memos = append(memos, "Nominal > Rp5.000.000: cek ketentuan Bea Meterai Rp10.000 pada kuitansi/perjanjian (UU 10/2020).")
	}

	return DocRequirements{
		RequiredDocs: docs,
		TaxMemos:     memos,
	}
}
