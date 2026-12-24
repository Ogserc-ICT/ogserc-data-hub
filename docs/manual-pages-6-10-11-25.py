"""
Source for the text changes on pages 6, 10, 11 and 25 of docs/OGSERC-Data-Hub-User-Manual.pdf (4-minute idle sign-out,
Messages, and supply against zero nomination no longer explainable). The manual has no other source, so these pages
were not redrawn: each original page is drawn back in horizontal bands, moved down where the new text is longer, and
the new text is printed by headless Chrome in the manual's styles (the Hub's Inter font) and drawn into the gaps.
Screenshots and all other text stay exactly as they were.

Run it against the manual as it was before these changes, not the current one, or the bands will be cut from pages
already changed:
    git show 97801e2:docs/OGSERC-Data-Hub-User-Manual.pdf > before.pdf
    python docs/manual-pages-6-10-11-25.py before.pdf docs/OGSERC-Data-Hub-User-Manual.pdf
Needs PyMuPDF (pip install pymupdf) and Google Chrome. Band positions are in points from the top of the A4 page.
"""
import pathlib, subprocess, sys, tempfile
import pymupdf

ROOT = pathlib.Path(__file__).resolve().parent.parent
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
TMP = pathlib.Path(tempfile.mkdtemp())
CSS = """
@font-face{font-family:Inter;src:url(FONT) format("woff2");font-weight:100 900}
@page{size:595pt 300pt;margin:0}
html,body{margin:0;padding:0}
body{font-family:Inter,sans-serif;color:#17201c;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.w{position:absolute;left:51pt;width:493.5pt;top:20pt}
p{font-size:10pt;line-height:15pt;margin:0}
b{font-weight:BOLD}
ul{margin:0;padding:0 0 0 15.6pt;font-size:10pt;line-height:15pt}
li{margin:0}
li::marker{content:none}
li{position:relative;list-style:none}
li::before{content:"";position:absolute;left:-11.1pt;top:7pt;width:3pt;height:3pt;border-radius:50%;background:#17201c}
table{width:100%;border-collapse:collapse;font-size:8.8pt;line-height:1.4}
td{text-align:left;vertical-align:top;padding:4.15pt 8pt 4.15pt 0}
td:first-child{font-weight:500}
"""
FONT = (ROOT / "src/app/fonts/InterVariable.woff2").as_uri()

def render(html, name, bold=600):
    """One fragment in the manual's styles, printed to a one-page PDF."""
    f = TMP / f"{name}.html"
    f.write_text(f"<!DOCTYPE html><html lang='en-GB'><head><meta charset='utf-8'><style>{CSS.replace('BOLD', str(bold)).replace('FONT', FONT)}</style></head><body><div class='w'>{html}</div></body></html>", encoding="utf-8")
    pdf = TMP / f"{name}.pdf"
    subprocess.run([CHROME, "--headless=new", "--no-pdf-header-footer", f"--print-to-pdf={pdf}", f.as_uri()], check=True, capture_output=True)
    d = pymupdf.open(pdf)
    assert d.page_count == 1, d.page_count
    return d

SRC, OUT = sys.argv[1], sys.argv[2]
orig = pymupdf.open(SRC)            # untouched copy to draw from
doc = pymupdf.open(SRC)
W = 595.0

def place(snip):
    """first glyph top, last glyph bottom, number of distinct line tops of a rendered fragment"""
    ls = []
    for b in snip[0].get_text("dict")["blocks"]:
        for l in b.get("lines", []): ls.append(l["bbox"])
    tops = sorted({round(r[1], 1) for r in ls})
    return min(r[1] for r in ls), max(r[3] for r in ls), len(tops)

def build(pno, parts):
    """parts: ("keep", y0, y1, dy) or ("snip", doc, target_first_top, pad_top)"""
    page = doc[pno]
    for x in page.get_contents(): doc.update_stream(x, b"")
    # Drop the old resources too, or the original images stay referenced beside the copies drawn below.
    doc.xref_set_key(page.xref, "Resources", "<<>>")
    for p in parts:
        if p[0] == "keep":
            _, y0, y1, dy = p
            page.show_pdf_page(pymupdf.Rect(0, y0 + dy, W, y1 + dy), orig, pno, clip=pymupdf.Rect(0, y0, W, y1))
        else:
            _, sd, target, pad = p
            top, bottom, _ = place(sd)
            off = target - top
            c0, c1 = top - pad, bottom + 3
            page.show_pdf_page(pymupdf.Rect(0, c0 + off, W, c1 + off), sd, 0, clip=pymupdf.Rect(0, c0, W, c1))

# ---- page 6: session paragraph; Messages bullet
s1 = render("<p>You are signed out after 4 minutes without activity, with a warning 30 seconds before, and after 12 hours in any case. Changing your password signs you out on every other device.</p>", "p6a")
s2 = render("<ul><li><b>Messages.</b> In the menu. Write to the Commission, or for staff to a licensee, and read the replies. A number beside it shows conversations with a new reply.</li></ul>", "p6b")
e1 = (place(s1)[2] - 1) * 15; n2 = place(s2)[2]
build(5, [("keep", 0, 246, 0), ("snip", s1, 249.7, 3), ("keep", 266, 649, e1), ("snip", s2, 653.2 + e1, 3),
          ("keep", 649, 700, e1 + 18 + (n2 - 1) * 15), ("keep", 790, 842, 0)])

# ---- page 10: zero nomination is no longer explainable
s1 = render("<ul><li>Energy supplied is more than 5% above nomination.</li></ul>", "p10a")
s2 = render("<p>All other errors and warnings must be corrected, including energy supplied against a zero or blank nomination. The full list is in Appendix A.</p>", "p10b")
e = (place(s2)[2] - 1) * 15
build(9, [("keep", 0, 397, 0), ("snip", s1, 400.4, 3), ("keep", 415, 527, 0), ("snip", s2, 530.9, 3), ("keep", 546, 780, e), ("keep", 790, 842, 0)])

# ---- page 11: answer under Messages instead of contacting the Commission
s1 = render("<p>The new return replaces <b>every row</b> you filed for that return and month, so always upload the complete return, not only the corrected rows. If your figures are right, explain why under <b>Messages</b>: select <b>New message</b>, or reply in a conversation the Commission has started.</p>", "p11a")
e = (place(s1)[2] - 3) * 15
build(10, [("keep", 0, 505, 0), ("snip", s1, 509.2, 3), ("keep", 553, 790, e), ("keep", 790, 842, 0)] if e <= 0 else
          [("keep", 0, 505, 0), ("snip", s1, 509.2, 3), ("keep", 553, 780, e), ("keep", 790, 842, 0)])

# ---- page 25: Sign-in row
s1 = render("<table><colgroup><col style='width:133.2pt'><col></colgroup><tr><td>Sign-in</td><td>Passwords hashed with bcrypt; signed session cookie, checked against the database on each page load. Sessions end after 4 minutes without activity (5 on the server, so the browser warns and acts first) or 12 hours after sign-in</td></tr></table>", "p25a")
n = place(s1)[2]; e = (n - 2) * 12.32
build(24, [("keep", 0, 222.7, 0), ("snip", s1, 227.5, 4), ("keep", 255.7, 780, e), ("keep", 790, 842, 0)])

doc.save(OUT, garbage=4, deflate=True)  # 4 also merges duplicate objects (fonts copied with each page)
