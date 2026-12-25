// Kenshi — SAK EMKM / SAK EP Financial Statement PDF Template (Typst)
// All dynamic data is loaded strictly from data.json (no string interpolation).

#let data = json("data.json")

// Institutional bank-ledger palette (matching Kenshi UI tokens)
#let navy = rgb("#0f2c46")
#let navy-deep = rgb("#081c2f")
#let brass = rgb("#c9a44c")
#let emerald = rgb("#0c5741")
#let clay = rgb("#a45a2b")
#let rust = rgb("#b02a1c")
#let ink = rgb("#0d2137")
#let ink-soft = rgb("#2b4055")
#let muted = rgb("#56677a")
#let line-c = rgb("#dde3e8")
#let paper = rgb("#f4f6f6")
#let emerald-soft = rgb("#e3f0e9")
#let amber-soft = rgb("#fbf0dc")
#let amber-ink = rgb("#74490d")
#let amber-line = rgb("#e8d2a9")
#let rust-soft = rgb("#fbe9e6")

#let is-closed = data.status == "closed"

// Format integer Rupiah with Indonesian dot grouping: -1500000 -> "−Rp1.500.000"
#let fmt-rp(n) = {
  let neg = n < 0
  let s = str(calc.abs(int(n)))
  let len = s.len()
  let out = ""
  for (i, ch) in s.clusters().enumerate() {
    if i > 0 and calc.rem(len - i, 3) == 0 {
      out += "."
    }
    out += ch
  }
  if neg { "−Rp" + out } else { "Rp" + out }
}

#let fmt-pct(v) = {
  let pct = calc.round(v * 100, digits: 1)
  str(pct).replace(".", ",") + "%"
}

#set document(
  title: "Laporan Keuangan — " + data.company_name + " (" + data.period.label + ")",
  author: data.company_name,
)

#set text(
  font: ("Helvetica Neue", "Helvetica", "Arial", "Liberation Sans", "DejaVu Sans"),
  size: 9pt,
  fill: ink,
  lang: "id",
)

#set page(
  paper: "a4",
  margin: (top: 22mm, bottom: 20mm, left: 16mm, right: 16mm),
  background: if not is-closed {
    place(
      center + horizon,
      rotate(
        -35deg,
        text(
          size: 72pt,
          weight: "bold",
          fill: rgb("#0f2c4610"),
          tracking: 6pt,
        )[DRAF],
      ),
    )
  } else { none },
  header: context {
    if counter(page).get().first() > 1 {
      block(
        width: 100%,
        below: 6pt,
        stroke: (bottom: 0.6pt + line-c),
        inset: (bottom: 4pt),
        grid(
          columns: (1fr, auto),
          align: (left + horizon, right + horizon),
          text(size: 7.5pt, weight: "semibold", fill: ink-soft)[
            #data.company_name · Laporan Keuangan #data.framework_label
          ],
          text(size: 7.5pt, fill: muted)[
            Periode #data.period.label · #if is-closed [FINAL] else [DRAF]
          ],
        ),
      )
    }
  },
  footer: context {
    if counter(page).get().first() > 1 {
      block(
        width: 100%,
        stroke: (top: 0.6pt + line-c),
        inset: (top: 5pt),
        grid(
          columns: (1fr, auto),
          align: (left + horizon, right + horizon),
          text(size: 7pt, fill: muted)[
            Disusun otomatis dari buku besar Kenshi · belum diaudit akuntan publik
          ],
          text(size: 7pt, weight: "medium", fill: ink-soft)[
            Halaman #counter(page).get().first() dari #counter(page).final().first()
          ],
        ),
      )
    }
  },
)

// Helper badge
#let pill(label, bg, fg, brd) = box(
  fill: bg,
  stroke: 0.6pt + brd,
  radius: 3pt,
  inset: (x: 6pt, y: 2.5pt),
  text(size: 7pt, weight: "semibold", fill: fg, tracking: 0.3pt)[#label],
)

// ===================================================================== COVER PAGE
#block(
  width: 100%,
  fill: navy-deep,
  radius: 6pt,
  inset: (x: 20pt, y: 16pt),
)[
  #grid(
    columns: (1fr, auto),
    align: (left + horizon, right + horizon),
    text(size: 8.5pt, weight: "bold", fill: brass, tracking: 1.5pt)[KENSHI · LAPORAN KEUANGAN],
    if is-closed {
      pill("FINAL · PERIODE DITUTUP", emerald-soft, emerald, emerald)
    } else {
      pill("DRAF · BELUM DIAUDIT", amber-soft, amber-ink, amber-line)
    },
  )
  #v(10pt)
  #text(size: 22pt, weight: "bold", fill: white)[#data.company_name]
  #v(3pt)
  #text(size: 10.5pt, fill: rgb("#d5dde5"))[
    Laporan Keuangan Entitas · #data.framework_label
  ]
  #v(8pt)
  #line(length: 100%, stroke: 0.6pt + rgb("#284664"))
  #v(6pt)
  #grid(
    columns: (1fr, 1fr, 1fr),
    column-gutter: 12pt,
    [
      #text(size: 6.5pt, fill: rgb("#93a8bd"), tracking: 0.8pt)[PERIODE PELAPORAN]
      #v(2pt)
      #text(size: 9.5pt, weight: "semibold", fill: white)[#data.period.label]
      #v(1pt)
      #text(size: 7.5pt, fill: rgb("#b8c7d5"))[#data.period.start s.d. #data.period.end]
    ],
    [
      #text(size: 6.5pt, fill: rgb("#93a8bd"), tracking: 0.8pt)[STANDAR & TUJUAN]
      #v(2pt)
      #text(size: 9.5pt, weight: "semibold", fill: white)[#data.framework_label]
      #v(1pt)
      #text(size: 7.5pt, fill: rgb("#b8c7d5"))[#data.profile.purpose_label]
    ],
    [
      #text(size: 6.5pt, fill: rgb("#93a8bd"), tracking: 0.8pt)[TANGGAL CETAK]
      #v(2pt)
      #text(size: 9.5pt, weight: "semibold", fill: white)[#data.generated_label]
      #v(1pt)
      #text(size: 7.5pt, fill: rgb("#b8c7d5"))[Mata uang: Rupiah (IDR)]
    ],
  )
]

#v(12pt)

// Executive KPI summary
#text(size: 8pt, weight: "bold", fill: muted, tracking: 0.8pt)[IKHTISAR EKSEKUTIF]
#v(5pt)
#grid(
  columns: (1fr, 1fr, 1fr, 1fr),
  column-gutter: 8pt,
  ..((
    ("Pendapatan", data.summary.revenue, emerald),
    ("Laba Bersih", data.summary.net_profit, if data.summary.net_profit >= 0 { navy } else { rust }),
    ("Total Aset", data.summary.total_assets, ink),
    ("Kas & Bank", data.summary.cash_and_bank, ink),
  ).map(item => block(
    width: 100%,
    fill: paper,
    stroke: 0.6pt + line-c,
    radius: 4pt,
    inset: (x: 9pt, y: 8pt),
  )[
    #text(size: 7.5pt, fill: muted)[#item.at(0)]
    #v(3pt)
    #text(size: 11pt, weight: "bold", fill: item.at(2))[#fmt-rp(item.at(1))]
  ])),
)

#v(12pt)

// Contents
#text(size: 8pt, weight: "bold", fill: muted, tracking: 0.8pt)[DAFTAR ISI]
#v(5pt)
#block(
  width: 100%,
  stroke: 0.6pt + line-c,
  radius: 4pt,
  inset: (x: 12pt, y: 7pt),
)[
  #for (idx, st) in data.statements.enumerate() [
    #grid(
      columns: (22pt, 1fr, auto),
      inset: (y: 2.5pt),
      text(size: 8.5pt, weight: "bold", fill: brass)[0#(idx + 1)],
      [
        #text(size: 8.5pt, weight: "semibold", fill: ink)[#st.title]
        #h(6pt)
        #text(size: 7.2pt, fill: muted)[#st.standard_ref]
      ],
      if st.tie_out.status == "pass" {
        text(size: 7.5pt, weight: "medium", fill: emerald)[Seimbang]
      } else {
        text(size: 7.5pt, weight: "medium", fill: amber-ink)[Perlu tinjauan]
      },
    )
    #line(length: 100%, stroke: 0.4pt + line-c)
  ]
  #grid(
    columns: (22pt, 1fr, auto),
    inset: (y: 2.5pt),
    text(size: 8.5pt, weight: "bold", fill: brass)[0#(data.statements.len() + 1)],
    [
      #text(size: 8.5pt, weight: "semibold", fill: ink)[Rekonsiliasi Fiskal]
      #h(6pt)
      #text(size: 7.2pt, fill: muted)[#data.tax.regime_label]
    ],
    text(size: 7.5pt, fill: muted)[Estimasi],
  )
  #line(length: 100%, stroke: 0.4pt + line-c)
  #grid(
    columns: (22pt, 1fr, auto),
    inset: (y: 2.5pt),
    text(size: 8.5pt, weight: "bold", fill: brass)[0#(data.statements.len() + 2)],
    [
      #text(size: 8.5pt, weight: "semibold", fill: ink)[Catatan atas Laporan Keuangan (CALK)]
      #h(6pt)
      #text(size: 7.2pt, fill: muted)[#data.disclosures.len() catatan]
    ],
    text(size: 7.5pt, fill: muted)[Pengungkapan],
  )
]

#v(12pt)

// Validation summary on cover
#text(size: 8pt, weight: "bold", fill: muted, tracking: 0.8pt)[VERIFIKASI PEMBUKUAN]
#v(5pt)
#table(
  columns: (1fr, auto, 1.3fr),
  stroke: (x, y) => if y == 0 { (bottom: 0.8pt + navy) } else { (bottom: 0.4pt + line-c) },
  fill: (_, y) => if y == 0 { paper } else { none },
  inset: (x: 8pt, y: 4pt),
  align: (left, center, left),
  text(size: 7.5pt, weight: "bold", fill: ink-soft)[Pemeriksaan],
  text(size: 7.5pt, weight: "bold", fill: ink-soft)[Status],
  text(size: 7.5pt, weight: "bold", fill: ink-soft)[Rincian],
  ..data.validations.map(v => (
    text(size: 8pt, fill: ink)[#v.label],
    if v.status == "pass" {
      pill("LULUS", emerald-soft, emerald, rgb("#bedbcd"))
    } else if v.status == "fail" {
      pill("GAGAL", rust-soft, rust, rgb("#ecc4be"))
    } else {
      pill("TINJAU", amber-soft, amber-ink, amber-line)
    },
    text(size: 7.5pt, fill: muted)[#v.detail],
  )).flatten(),
)

#v(10pt)
#block(
  width: 100%,
  fill: paper,
  stroke: (left: 2.5pt + navy),
  inset: (x: 10pt, y: 6pt),
)[
  #text(size: 7pt, fill: ink-soft)[
    *Catatan Penyusunan:* Laporan ini dibentuk secara deterministik dari jurnal yang telah diposting pada buku besar Kenshi (sistem double-entry, append-only). Angka pada draf belum melalui audit eksternal oleh akuntan publik independen.
  ]
]

// ===================================================================== STATEMENTS
#for (idx, st) in data.statements.enumerate() {
  pagebreak()
  block(width: 100%, below: 10pt)[
    #grid(
      columns: (1fr, auto),
      align: (left + bottom, right + bottom),
      [
        #text(size: 7.5pt, weight: "bold", fill: brass, tracking: 1pt)[BAGIAN 0#(idx + 1) · #upper(st.standard_ref)]
        #v(3pt)
        #text(size: 16pt, weight: "bold", fill: navy)[#st.title]
        #v(2pt)
        #text(size: 8pt, fill: muted)[#data.company_name · Periode #data.period.label · Basis: #st.basis]
      ],
      if st.tie_out.status == "pass" {
        pill("SEIMBANG", emerald-soft, emerald, rgb("#bedbcd"))
      } else {
        pill("PERLU TINJAUAN", amber-soft, amber-ink, amber-line)
      },
    )
    #v(6pt)
    #line(length: 100%, stroke: 1.4pt + navy)
  ]

  let rows = ()
  for blk in st.blocks {
    rows.push(
      table.cell(
        colspan: 3,
        fill: paper,
        inset: (x: 8pt, y: 5pt),
        text(size: 7.5pt, weight: "bold", fill: navy, tracking: 0.4pt)[#upper(blk.label)],
      )
    )
    for ln in blk.lines {
      let is-total = ln.at("emphasis", default: "") == "total"
      let is-sub = ln.at("emphasis", default: "") == "subtotal"
      let pad-left = 8pt + (ln.at("level", default: 0) * 12pt)
      let row-bg = if is-total { rgb("#e7eef5") } else if is-sub { rgb("#f8f9fa") } else { none }
      let txt-weight = if is-total or is-sub { "bold" } else { "regular" }
      let amt-color = if is-total { navy } else if ln.amount < 0 { clay } else { ink }
      rows.push(
        table.cell(
          fill: row-bg,
          inset: (left: pad-left, right: 8pt, top: 4.5pt, bottom: 4.5pt),
          [
            #text(size: 8.5pt, weight: txt-weight, fill: ink)[#ln.label]
            #if ln.at("memo", default: "") != "" [
              #linebreak()
              #text(size: 7pt, fill: muted)[#ln.memo]
            ]
          ],
        )
      )
      rows.push(
        table.cell(
          fill: row-bg,
          inset: (x: 6pt, y: 4.5pt),
          align: center + horizon,
          text(size: 7pt, fill: muted)[#ln.at("note_ref", default: "")],
        )
      )
      rows.push(
        table.cell(
          fill: row-bg,
          inset: (x: 8pt, y: 4.5pt),
          align: right + horizon,
          text(size: 8.5pt, weight: txt-weight, fill: amt-color)[#fmt-rp(ln.amount)],
        )
      )
    }
  }

  table(
    columns: (1fr, 34pt, 108pt),
    stroke: (x, y) => if y == 0 {
      (bottom: 0.9pt + navy)
    } else {
      (bottom: 0.4pt + line-c)
    },
    fill: (_, y) => if y == 0 { rgb("#f1f3f2") } else { none },
    align: (left, center, right),
    inset: (x: 8pt, y: 5pt),
    text(size: 7.5pt, weight: "bold", fill: ink-soft)[Uraian Pos],
    text(size: 7.5pt, weight: "bold", fill: ink-soft)[Ref],
    text(size: 7.5pt, weight: "bold", fill: ink-soft)[Jumlah (IDR)],
    ..rows,
  )

  v(8pt)
  block(
    width: 100%,
    fill: if st.tie_out.status == "pass" { emerald-soft } else { amber-soft },
    stroke: 0.6pt + (if st.tie_out.status == "pass" { rgb("#bedbcd") } else { amber-line }),
    radius: 4pt,
    inset: (x: 10pt, y: 7pt),
  )[
    #text(size: 7.5pt, weight: "bold", fill: if st.tie_out.status == "pass" { emerald } else { amber-ink })[
      #st.tie_out.label:
    ]
    #h(4pt)
    #text(size: 7.5pt, fill: ink-soft)[#st.tie_out.detail]
  ]

  if st.at("note", default: "") != "" {
    v(6pt)
    text(size: 7.5pt, style: "italic", fill: muted)[#st.note]
  }
}

// ===================================================================== TAX RECONCILIATION
#pagebreak()
#block(width: 100%, below: 10pt)[
  #text(size: 7.5pt, weight: "bold", fill: brass, tracking: 1pt)[BAGIAN 0#(data.statements.len() + 1) · PERPAJAKAN]
  #v(3pt)
  #text(size: 16pt, weight: "bold", fill: navy)[Rekonsiliasi Fiskal]
  #v(2pt)
  #text(size: 8pt, fill: muted)[#data.company_name · Rezim: #data.tax.regime_label]
  #v(6pt)
  #line(length: 100%, stroke: 1.4pt + navy)
]

#let tax-rows = (
  (
    table.cell(inset: (x: 8pt, y: 5pt), text(size: 8.5pt, fill: ink)[Laba (rugi) komersial]),
    table.cell(inset: (x: 8pt, y: 5pt), align: right, text(size: 8.5pt, weight: "medium", fill: ink)[#fmt-rp(data.tax.laba_komersial)]),
  ),
)
#for c in data.tax.corrections {
  tax-rows.push((
    table.cell(inset: (left: 16pt, right: 8pt, top: 4.5pt, bottom: 4.5pt), [
      #text(size: 8.5pt, fill: ink-soft)[#c.label]
      #if c.at("note", default: "") != "" [ #linebreak() #text(size: 7pt, fill: muted)[#c.note] ]
    ]),
    table.cell(inset: (x: 8pt, y: 4.5pt), align: right, text(size: 8.5pt, fill: if c.amount < 0 { clay } else { ink })[#fmt-rp(c.amount)]),
  ))
}
#tax-rows.push((
  table.cell(fill: paper, inset: (x: 8pt, y: 5.5pt), text(size: 8.5pt, weight: "bold", fill: ink)[#data.tax.base_label]),
  table.cell(fill: paper, inset: (x: 8pt, y: 5.5pt), align: right, text(size: 8.5pt, weight: "bold", fill: ink)[#fmt-rp(data.tax.base)]),
))
#tax-rows.push((
  table.cell(inset: (x: 8pt, y: 5pt), text(size: 8.5pt, fill: ink-soft)[Tarif pajak (#data.tax.rate_label)]),
  table.cell(inset: (x: 8pt, y: 5pt), align: right, text(size: 8.5pt, fill: ink-soft)[#fmt-pct(data.tax.rate)]),
))
#tax-rows.push((
  table.cell(fill: rgb("#e7eef5"), inset: (x: 8pt, y: 6pt), text(size: 9pt, weight: "bold", fill: navy)[#data.tax.tax_label]),
  table.cell(fill: rgb("#e7eef5"), inset: (x: 8pt, y: 6pt), align: right, text(size: 9pt, weight: "bold", fill: navy)[#fmt-rp(data.tax.tax_due)]),
))

#table(
  columns: (1fr, 120pt),
  stroke: (x, y) => if y == 0 { (bottom: 0.9pt + navy) } else { (bottom: 0.4pt + line-c) },
  fill: (_, y) => if y == 0 { rgb("#f1f3f2") } else { none },
  align: (left, right),
  inset: (x: 8pt, y: 5pt),
  text(size: 7.5pt, weight: "bold", fill: ink-soft)[Komponen],
  text(size: 7.5pt, weight: "bold", fill: ink-soft)[Nilai (IDR)],
  ..tax-rows.flatten(),
)

#if data.tax.notes.len() > 0 {
  v(10pt)
  text(size: 7.5pt, weight: "bold", fill: muted, tracking: 0.6pt)[CATATAN PAJAK]
  v(4pt)
  for n in data.tax.notes {
    [- #text(size: 8pt, fill: ink-soft)[#n]]
  }
}

// ===================================================================== DISCLOSURES (CALK)
#pagebreak()
#block(width: 100%, below: 10pt)[
  #text(size: 7.5pt, weight: "bold", fill: brass, tracking: 1pt)[BAGIAN 0#(data.statements.len() + 2) · PENGUNGKAPAN]
  #v(3pt)
  #text(size: 16pt, weight: "bold", fill: navy)[Catatan atas Laporan Keuangan (CALK)]
  #v(2pt)
  #text(size: 8pt, fill: muted)[#data.company_name · Periode #data.period.label · #data.framework_label]
  #v(6pt)
  #line(length: 100%, stroke: 1.4pt + navy)
]

#for d in data.disclosures {
  block(
    width: 100%,
    breakable: false,
    stroke: 0.6pt + line-c,
    radius: 4pt,
    inset: (x: 10pt, y: 8pt),
    below: 8pt,
  )[
    #grid(
      columns: (1fr, auto),
      align: (left + horizon, right + horizon),
      [
        #text(size: 7.5pt, weight: "bold", fill: brass)[#d.ref]
        #h(6pt)
        #text(size: 9pt, weight: "bold", fill: ink)[#d.title]
      ],
      if d.status == "confirmed" {
        pill("TERKONFIRMASI", emerald-soft, emerald, rgb("#bedbcd"))
      } else if d.status == "not_applicable" {
        pill("TIDAK BERLAKU", paper, muted, line-c)
      } else {
        pill("BELUM DIKONFIRMASI", amber-soft, amber-ink, amber-line)
      },
    )
    #v(4pt)
    #let body = d.at("text", default: none)
    #let draft = d.at("draft", default: none)
    #if body != none and body != "" {
      text(size: 8pt, fill: ink-soft)[#body]
    } else if draft != none and draft != "" {
      text(size: 8pt, style: "italic", fill: ink-soft)[#draft]
    } else if d.facts.len() > 0 {
      for f in d.facts {
        [- #text(size: 7.8pt, fill: muted)[#f]]
      }
    } else {
      text(size: 7.8pt, fill: muted)[#d.requirement]
    }
  ]
}

// ===================================================================== SIGNATURE BLOCK
#v(14pt)
#block(
  width: 100%,
  breakable: false,
  stroke: (top: 0.8pt + navy),
  inset: (top: 12pt),
)[
  #text(size: 8pt, weight: "bold", fill: muted, tracking: 0.8pt)[PENGESAHAN LAPORAN]
  #v(10pt)
  #grid(
    columns: (1fr, 1fr),
    column-gutter: 32pt,
    [
      #text(size: 8pt, fill: muted)[Disusun oleh,]
      #v(34pt)
      #line(length: 80%, stroke: 0.6pt + ink-soft)
      #v(3pt)
      #text(size: 8.5pt, weight: "semibold", fill: ink)[#if data.profile.preparer != "" [#data.profile.preparer] else [Pemilik / Penyusun]]
      #linebreak()
      #text(size: 7pt, fill: muted)[Penyusun Laporan]
    ],
    [
      #text(size: 8pt, fill: muted)[Disetujui oleh,]
      #v(34pt)
      #line(length: 80%, stroke: 0.6pt + ink-soft)
      #v(3pt)
      #text(size: 8.5pt, weight: "semibold", fill: ink)[#if data.profile.approver != "" [#data.profile.approver] else [Pemilik / Penyetuju]]
      #linebreak()
      #text(size: 7pt, fill: muted)[Penyetuju · #data.generated_label]
    ],
  )
]
