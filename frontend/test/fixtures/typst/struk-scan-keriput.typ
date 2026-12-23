// Scanned-looking receipt PDF + image: an image-only PDF (no text layer) built
// from the receipt raster, tilted, creased, with a stamp and a coffee ring.
#set page(width: 10cm, height: 22cm, margin: 0pt, fill: rgb("#f3efe4"))

#place(top + left, dx: 0.75cm, dy: 0.5cm, rotate(-2.2deg, image("struk-base.png", width: 8.5cm)))

// Fold / crease lines across the paper.
#place(top + left, dy: 6.4cm, rotate(1.1deg, line(length: 10.8cm, stroke: 1.1pt + rgb("#a99b80"))))
#place(top + left, dy: 14.6cm, rotate(-0.8deg, line(length: 10.8cm, stroke: 0.8pt + rgb("#bfb39b"))))
#place(top + left, dx: 4.4cm, dy: 0.2cm, rotate(3deg, line(length: 21.5cm, stroke: 0.6pt + rgb("#c4b8a1"))))
#place(top + left, dx: 1.2cm, dy: 6.5cm, rotate(-1deg, polygon((0cm, 0cm), (7.6cm, 0.15cm), (7.5cm, 0.55cm), (0cm, 0.3cm), fill: rgb("#d8cfbb"))))

// Coffee ring and a faded stamp.
#place(top + left, dx: 6.7cm, dy: 3.1cm, circle(radius: 1.05cm, stroke: 1.3pt + rgb("#9b7d55")))
#place(top + left, dx: 6.7cm, dy: 3.1cm, circle(radius: 0.72cm, stroke: 0.4pt + rgb("#b59b77")))
#place(top + right, dx: -0.55cm, dy: 9.3cm, rotate(-12deg, box(stroke: 1.5pt + rgb("#4e7d5b"), inset: 4pt, radius: 2pt, text(fill: rgb("#4e7d5b"), size: 11pt, weight: "bold")[LUNAS])))
