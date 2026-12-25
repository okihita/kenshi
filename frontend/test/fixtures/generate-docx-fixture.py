"""Build the minimal OOXML table fixture mutasi-bank.docx (no dependencies).

Run from frontend/: python3 test/fixtures/generate-docx-fixture.py
"""
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).resolve().parent
OUT = HERE / "files" / "mutasi-bank.docx"

rows = [
    ("Tanggal", "Keterangan", "Mutasi"),
    ("05 Des 2026", "SETTLEMENT GOFOOD 1201", "4.500.000"),
    ("05 Des 2026", "TRANSFER KE UD BIJI KOPI GAYO 1205", "-9.900.000"),
    ("09 Des 2026", "SEWA RUKO JL BRAGA DES", "-7.500.000"),
    ("12 Des 2026", "TRANSFER KE ANDI 0921", "-250.000"),
    ("15 Des 2026", "QRIS KOPI KANTOR 1212", "1.250.000"),
    ("19 Des 2026", "BIAYA ADMIN BANK", "-15.000"),
]


def cell(text: str) -> str:
    return (
        "<w:tc><w:tcPr><w:tcW w:w=\"3000\" w:type=\"dxa\"/></w:tcPr>"
        f"<w:p><w:r><w:t xml:space=\"preserve\">{escape(text)}</w:t></w:r></w:p></w:tc>"
    )


def row(cells) -> str:
    return "<w:tr>" + "".join(cell(c) for c in cells) + "</w:tr>"


def para(text: str, bold: bool = False) -> str:
    rpr = "<w:rPr><w:b/></w:rPr>" if bold else ""
    return f"<w:p><w:r>{rpr}<w:t xml:space=\"preserve\">{escape(text)}</w:t></w:r></w:p>"


body = (
    para("REKENING KORAN — MUTASI BANK", bold=True)
    + para("Bank Nusantara Cabang Bandung — PT Kopi Lereng Merbabu — Periode Desember 2026")
    + "<w:tbl><w:tblPr><w:tblW w:w=\"9000\" w:type=\"dxa\"/></w:tblPr>"
    + "<w:tblGrid><w:gridCol w:w=\"3000\"/><w:gridCol w:w=\"3000\"/><w:gridCol w:w=\"3000\"/></w:tblGrid>"
    + "".join(row(r) for r in rows)
    + "</w:tbl>"
    + para("Saldo awal Rp 45.000.000 · Saldo akhir Rp 33.085.000")
)

document = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    f"<w:body>{body}<w:sectPr/></w:body></w:document>"
)

content_types = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    '<Default Extension="xml" ContentType="application/xml"/>'
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
    "</Types>"
)
rels = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
    "</Relationships>"
)

with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", content_types)
    z.writestr("_rels/.rels", rels)
    z.writestr("word/document.xml", document)
print(f"wrote {OUT}")
