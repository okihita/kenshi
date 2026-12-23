#set page(width: 15cm, height: 21cm, margin: 1.25cm, fill: rgb("#fffdf8"))
#set text(size: 9.5pt, font: "Helvetica", lang: "id", fill: rgb("#17252f"))

#let stamp(body, rot) = rotate(rot, box(
  stroke: 1.6pt + rgb("#b02a1c"),
  inset: 5pt,
  radius: 2pt,
  text(fill: rgb("#b02a1c"), size: 13pt, weight: "bold")[#body],
))

#place(top + left, dx: 4.8cm, dy: 5.7cm, text(size: 43pt, fill: rgb("#e9e5da"), weight: "bold")[SALINAN])
#place(top + right, dx: -1.9cm, dy: 7.6cm, stamp("LUNAS", -9deg))

#grid(columns: (1.2fr, 1fr), align: (left, right), [
  #text(size: 15pt, weight: "bold")[UD BIJI KOPI GAYO] \
  Jl. Braga No. 12, Bandung \
  NPWP 01.234.567.8-000 \
  rekening: 123-456-7890
], [
  #text(size: 12pt, weight: "bold")[TAGIHAN VENDOR] \
  No. Invoice INV-BBG-1205 \
  Tanggal 05 Des 2026 \
  Jatuh tempo 20 Des 2026
])

#v(0.8cm)

#grid(columns: (1fr, 1fr), [
  *Kepada* \
  PT Kopi Lereng Merbabu \
  Jl. Merbabu No. 8, Bandung
], [
  *Dari* \
  UD Biji Kopi Gayo \
  Bagian Penagihan
])

#v(1cm)

#table(
  columns: (1fr, 2.2cm),
  stroke: (x, y) => if y == 0 { (top: 0.8pt, bottom: 0.8pt) } else { (bottom: 0.4pt + rgb("#d8d6cf")) },
  inset: (x: 4pt, y: 6pt),
  align: (left, right),
  [*Deskripsi*], [*Jumlah*],
  [Pembelian biji kopi Arabika Gayo 50 kg], [Rp 9.900.000],
  [Ongkos kirim], [Rp 150.000],
  [*Total tagihan*], [*Rp 10.050.000*],
)

#v(0.5cm)
#text(size: 8.5pt, fill: rgb("#5a6470"))[
  Pembayaran paling lambat 20 Des 2026 ke rekening di atas. Cantumkan nomor invoice pada berita transfer.
]
#place(bottom + center, dy: -1.1cm, text(size: 8pt, fill: rgb("#8a8f93"))[Halaman 1 dari 1 · dicetak dari sistem demo])
