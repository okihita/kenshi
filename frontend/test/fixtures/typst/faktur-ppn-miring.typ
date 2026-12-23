#set page(width: 18cm, height: 25cm, margin: 2.4cm, fill: rgb("#fffdf9"))
#set text(size: 9.5pt, font: "Helvetica", lang: "id", fill: rgb("#17252f"))

#let stamp(body, rot) = rotate(rot, box(
  stroke: 1.5pt + rgb("#7d2a1e"),
  inset: 5pt,
  radius: 2pt,
  text(fill: rgb("#7d2a1e"), size: 12pt, weight: "bold")[#body],
))

#rotate(-5deg, reflow: true)[
  #place(top + center)[#text(size: 14pt, weight: "bold")[FAKTUR PENJUALAN]]
  #v(0.1cm)
  #grid(columns: (1fr, 1fr), [
    *Kopi Lereng Merbabu* \
    Jl. Braga No. 12, Bandung \
    NPWP 01.234.567.8-000
  ], align(right)[
    Invoice No: INV-KK-1202 \
    Tanggal 02/12/2026 \
    Jatuh tempo 16/12/2026
  ])
  #v(0.8cm)
  #grid(columns: (1fr, 1fr), [
    *Kepada* \
    PT Kopi Kantor \
    Jl. Asia Afrika No. 5, Bandung
  ], [
    *Dari* \
    Kopi Lereng Merbabu \
    Bagian Penjualan
  ])
  #v(0.9cm)
  #table(
    columns: (1fr, 2.4cm),
    stroke: (x, y) => if y == 0 { (top: 0.8pt, bottom: 0.8pt) } else { (bottom: 0.4pt + rgb("#dcd9d1")) },
    inset: (x: 4pt, y: 6pt),
    align: (left, right),
    [*Deskripsi*], [*Jumlah*],
    [Paket kopi kantor Desember 20 kg], [Rp 24.775.000],
    [PPN 11%], [Rp 3.025.025],
    [*Total*], [*Rp 27.500.000,-*],
  )
  #v(0.5cm)
  #text(size: 8.5pt)[ Pembayaran melalui transfer bank. Terima kasih sudah berlangganan. ]
]

#place(top + right, dx: -1.4cm, dy: 8.4cm, stamp("DIBAYAR", -10deg))
#place(bottom + center, dy: -0.9cm, text(size: 8pt, fill: rgb("#8b8d8f"))[Faktur pajak penjualan · halaman 1])
