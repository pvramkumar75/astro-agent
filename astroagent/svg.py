"""South Indian style KP chart drawn as SVG."""
from html import escape

from . import kp

CELLS = {11: (0, 0), 0: (1, 0), 1: (2, 0), 2: (3, 0), 3: (3, 1), 4: (3, 2), 5: (3, 3),
         6: (2, 3), 7: (1, 3), 8: (0, 3), 9: (0, 2), 10: (0, 1)}
GLYPHS = "♈♉♊♋♌♍♎♏♐♑♒♓"
ROMAN = ("I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII")
W, H = 230, 190


def draw(chart, title=""):
    items = {s: [] for s in range(12)}
    for i, cusp in enumerate(chart["cusps"]):
        items[cusp["sign"]].append((cusp["deg"], ROMAN[i], cusp, "cusp", "c%d" % (i + 1)))
    for code in kp.PLANETS + kp.OUTER:
        p = chart["planets"][code]
        kind = "retro" if p["retro"] else "outer" if code in kp.OUTER else "planet"
        items[p["sign"]].append((p["deg"], code + (" R" if p["retro"] else ""), p, kind, code))
    f = chart["fortuna"]
    items[f["sign"]].append((f["deg"], "Fo", f, "outer", "Fo"))

    out = ['<svg class="kpchart" viewBox="0 0 %d %d" xmlns="http://www.w3.org/2000/svg" role="img" '
           'aria-label="South Indian KP chart">' % (W * 4 + 4, H * 4 + 4)]
    for sign, (col, row) in CELLS.items():
        x, y = col * W + 2, row * H + 2
        content = sorted(items[sign], key=lambda it: it[0])
        lagna = chart["cusps"][0]["sign"] == sign
        out.append('<rect class="cell%s" x="%d" y="%d" width="%d" height="%d"/>'
                   % (" lagna" if lagna else "", x, y, W, H))
        out.append('<text class="sign" x="%d" y="%d">%s %s</text>'
                   % (x + 7, y + 17, GLYPHS[sign], kp.SIGNS[sign].upper()))
        out.append('<text class="sign" x="%d" y="%d" text-anchor="end">%s</text>'
                   % (x + W - 7, y + 17, kp.SIGN_LORDS[sign]))
        step = min(18, (H - 34) / max(1, len(content)))
        size = min(14, step - 1)
        for n, (deg, label, data, kind, pick) in enumerate(content):
            ty = y + 24 + step * (n + 0.75)
            # a transparent strip behind each line makes it easy to tap
            out.append('<g class="%s pick" data-pick="%s" style="font-size:%.1fpx"><rect class="hit" x="%d" y="%.1f" '
                       'width="%d" height="%.1f"/><text x="%d" y="%.1f" class="lbl">%s</text>'
                       '<text x="%d" y="%.1f">%s</text><text class="lords" x="%d" y="%.1f" text-anchor="end">'
                       '%s·%s</text></g>' % (kind, pick, size, x + 3, ty - step * 0.8, W - 6, step, x + 9, ty, label,
                                             x + 58, ty, escape(kp.dms(deg)), x + W - 8, ty,
                                             data["star_lord"], data["sub_lord"]))
    details = chart["details"]
    cx = W * 2 + 2
    lines = [("name", title or details.get("name") or "Horoscope"),
             ("kind", {"birth": "Birth Chart", "horary": "Horary Chart %s" % (chart["horary_number"] or ""),
                       "time": "Time Chart"}[details["kind"]]),
             ("info", details["date"]), ("info", details["time"]),
             ("info", details.get("place") or ""),
             ("info", "%.4f, %.4f" % (float(details["lat"]), float(details["lon"]))),
             ("info", "KP New ayanamsa %s" % kp.dms(chart["ayanamsa"]))]
    out.append('<rect class="centre" x="%d" y="%d" width="%d" height="%d"/>' % (W + 2, H + 2, W * 2, H * 2))
    out.append('<text class="om" x="%d" y="%d" text-anchor="middle">ॐ</text>' % (cx, H + 78))
    for i, (cls, text) in enumerate(lines):
        out.append('<text class="%s" x="%d" y="%d" text-anchor="middle">%s</text>'
                   % (cls, cx, H + 120 + i * 30, escape(str(text)[:44])))
    out.append("</svg>")
    return "".join(out)
