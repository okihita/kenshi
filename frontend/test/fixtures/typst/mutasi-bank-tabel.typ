#set page(width: 19cm, height: 23cm, margin: 1.25cm, fill: rgb("#fffefb"))
#set text(size: 8.8pt, font: "Helvetica", lang: "id", fill: rgb("#17252f"))

#place(top + left, dx: 5.6cm, dy: 8cm, rotate(-14deg)[#text(size: 48pt, fill: rgb("#eceae2"), weight: "bold")[REKENING KORAN]])
#place(top + center, dx: 0.4cm, dy: 0.4cm, line(length: 17cm, stroke: 0.7pt + rgb("#d7d4cb")))
#place(bottom + center, dy: -4cm, line(length: 17cm, stroke: 0.5pt + rgb("#e5e2da")))

#text(size: 14pt, weight: "bold")[BANK NUSANTARA CABANG BANDUNG]
#h(0.3cm)
#text(size: 9pt)[REKENING KORAN — MUTASI BANK]
#v(0.2cm)
#grid(columns: (1fr, auto), [
  Nama pemilik: PT Kopi Lereng Merbabu \
  No. rekening: 123-456-7890
], [
  Periode: 1–31 Desember 2026 \
  Dicetak: 23 Des 2026
])
#v(0.5cm)

#table(
  columns: (2.7cm, 1fr, 3.2cm),
  stroke: (x, y) => if y == 0 { (top: 1pt, bottom: 1pt) } else { (bottom: 0.45pt + rgb("#d5d3ca")) },
  inset: (x: 5pt, y: 7pt),
  align: (left, left, right),
  table.header([*Tanggal*], [*Keterangan*], [*Mutasi*]),
  [05 Des 2026], [SETTLEMENT GOFOOD 1201], [+4.500.000],
  [05 Des 2026], [TRANSFER KE UD BIJI KOPI GAYO 1205], [-9.900.000],
  [09 Des 2026], [SEWA RUKO JL BRAGA DES], [-7.500.000],
  [12 Des 2026], [TRANSFER KE ANDI 0921], [-250.000],
  [15 Des 2026], [QRIS KOPI KANTOR 1212], [+1.250.000],
  [19 Des 2026], [BIAYA ADMIN BANK], [-15.000],
)

#v(0.5cm)
#grid(columns: (1fr, 6cm), [
  Catatan: transaksi bertanda minus adalah uang keluar. \
  Setiap baris adalah mutasi yang sah dari rekening tersebut.
], align(right)[
  Saldo awal: Rp 45.000.000 \
  Saldo akhir: Rp 33.085.000
])

#place(bottom + right, dy: -1.0cm, dx: -0.6cm, rotate(-8deg, box(stroke: 1.2pt + rgb("#1f6f5c"), inset: 4pt, radius: 2pt, text(fill: rgb("#1f6f5c"), size: 10pt, weight: "bold")[ARSIP VALID])))
