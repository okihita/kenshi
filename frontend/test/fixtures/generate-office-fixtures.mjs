// Regenerate the spreadsheet fixtures used by the AI Box intake tests.
// Run after `npm install` inside frontend:
//   node test/fixtures/generate-office-fixtures.mjs
import * as XLSX from "xlsx";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "files");

const writeBook = (book, filename, bookType) => {
  const data = XLSX.write(book, { type: "buffer", bookType });
  fs.writeFileSync(path.join(out, filename), data);
};

const bank = XLSX.utils.aoa_to_sheet([
  ["BANK NUSANTARA CABANG BANDUNG"],
  ["REKENING KORAN — MUTASI BANK"],
  ["Nama pemilik", "PT Kopi Lereng Merbabu"],
  ["Periode", "1–31 Desember 2026"],
  [],
  ["Tanggal", "Keterangan", "Mutasi"],
  ["05 Des 2026", "SETTLEMENT GOFOOD 1201", "4.500.000"],
  ["05 Des 2026", "TRANSFER KE UD BIJI KOPI GAYO 1205", "-9.900.000"],
  ["09 Des 2026", "SEWA RUKO JL BRAGA DES", "-7.500.000"],
  ["12 Des 2026", "TRANSFER KE ANDI 0921", "-250.000"],
  ["15 Des 2026", "QRIS KOPI KANTOR 1212", "1.250.000"],
  ["19 Des 2026", "BIAYA ADMIN BANK", "-15.000"],
]);
const bankBook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(bankBook, bank, "Mutasi Bank");
writeBook(bankBook, "mutasi-bank.xlsx", "xlsx");

const bill = XLSX.utils.aoa_to_sheet([
  ["TAGIHAN VENDOR"],
  ["Invoice No", "INV-BBG-1205"],
  ["Tanggal", "05 Des 2026"],
  ["Jatuh tempo", "20 Des 2026"],
  ["Vendor", "UD Biji Kopi Gayo"],
  ["Customer", "PT Kopi Lereng Merbabu"],
  ["Deskripsi", "Pembelian biji kopi Arabika Gayo 50 kg"],
  ["PPN", "Rp 0"],
  ["Total", "Rp 9.900.000"],
]);
const billBook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(billBook, bill, "Tagihan");
writeBook(billBook, "tagihan-vendor.xls", "biff8");

console.log("wrote mutasi-bank.xlsx + tagihan-vendor.xls");
