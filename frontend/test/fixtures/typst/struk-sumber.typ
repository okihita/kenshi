#set page(width: 8.6cm, height: 19cm, margin: 0.8cm, fill: rgb("#fbf8ef"))
#set text(size: 9.2pt, font: "Helvetica", lang: "id", fill: rgb("#1b1b1b"))

#align(center)[
  #text(size: 13pt, weight: "bold")[KEDAI KOPI LERENG] \
  Jl. Braga No. 12, Bandung \
  Telp 022-555-0123
]
#v(0.3cm)
#align(center)[#text(size: 10pt, weight: "bold")[STRUK PEMBELIAN]]
#v(0.2cm)
#grid(columns: (1fr, auto), [
  Toko: Kedai Kopi Lereng \
  Tanggal: 05 Des 2026 \
  No. Nota: NOTA-1205
], align(right)[
  Kasir: Rani \
  Shift: Pagi \
  Meja: 04
])
#v(0.2cm)
#line(length: 100%, stroke: 0.8pt + rgb("#444"))
#table(
  columns: (1fr, auto),
  stroke: none,
  inset: (x: 2pt, y: 5pt),
  align: (left, right),
  [2x Biji Kopi Arabika Gayo 50 kg], [Rp 9.900.000],
  [1x Kemasan Cup 100 pcs], [Rp 150.000],
)
#line(length: 100%, stroke: 0.8pt + rgb("#444"))
#grid(columns: (1fr, auto), inset: (x: 2pt, y: 4pt), [
  Subtotal \
  Total \
  Tunai \
  Kembali
], align(right)[
  Rp 10.050.000 \
  *Rp 10.050.000* \
  Rp 10.100.000 \
  Rp 50.000
])
#v(0.25cm)
#align(center)[#text(size: 8pt)[Terima kasih · Barang yang sudah dibeli tidak dapat ditukar]]
#v(0.4cm)
#align(center)[#text(size: 8pt)[\*\*\*]]
