"""Krishnamurti Paddhati constants: signs, stars, subs and ayanamsa."""
from functools import lru_cache

from . import ephem

PLANETS = ("Su", "Mo", "Ma", "Me", "Ju", "Ve", "Sa", "Ra", "Ke")
NODES = ("Ra", "Ke")
OUTER = ("Ur", "Ne", "Pl")
NAMES = {"Su": "Sun", "Mo": "Moon", "Ma": "Mars", "Me": "Mercury", "Ju": "Jupiter",
         "Ve": "Venus", "Sa": "Saturn", "Ra": "Rahu", "Ke": "Ketu", "Fo": "Fortuna",
         "Ur": "Uranus", "Ne": "Neptune", "Pl": "Pluto"}
SHORT = {v.lower(): k for k, v in NAMES.items()}
SIGNS = ("Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio",
         "Sagittarius", "Capricorn", "Aquarius", "Pisces")
SIGN_LORDS = ("Ma", "Ve", "Me", "Mo", "Su", "Me", "Ve", "Ma", "Ju", "Sa", "Sa", "Ju")
STARS = ("Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu",
         "Pushya", "Ashlesha", "Magha", "Purva Phalguni", "Uttara Phalguni", "Hasta",
         "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha", "Mula", "Purva Ashadha",
         "Uttara Ashadha", "Shravana", "Dhanishta", "Shatabhisha", "Purva Bhadrapada",
         "Uttara Bhadrapada", "Revati")
DASHA_ORDER = ("Ke", "Ve", "Su", "Mo", "Ma", "Ra", "Ju", "Sa", "Me")
DASHA_YEARS = {"Ke": 7, "Ve": 20, "Su": 6, "Mo": 10, "Ma": 7, "Ra": 18, "Ju": 16, "Sa": 19, "Me": 17}
WEEKDAY_LORDS = ("Mo", "Ma", "Me", "Ju", "Ve", "Sa", "Su")  # Monday first
STAR_SPAN = 360.0 / 27

MOVABLE, FIXED, COMMON = (0, 3, 6, 9), (1, 4, 7, 10), (2, 5, 8, 11)
ELEMENTS = ("Fire", "Land", "Air", "Water")
BARREN_SIGNS = (0, 2, 4, 5)  # Aries, Gemini, Leo, Virgo

# "KP New" ayanamsa, anchored so that it reads 23°44'30" on 25 March 1998
AYANAMSA_ANCHOR_T = (2450897.98194 - ephem.J2000) / 36525.0
AYANAMSA_ANCHOR = 23.741872


def ayanamsa(jd_ut):
    t = ephem.centuries_tt(jd_ut)

    def precession(c):
        return (5028.796195 * c + 1.1054348 * c * c) / 3600.0

    return AYANAMSA_ANCHOR + precession(t) - precession(AYANAMSA_ANCHOR_T)


def sub_chain(lon, depth=3):
    """Star lord, sub lord, sub-sub lord ... of a sidereal longitude."""
    lon %= 360.0
    star = int(lon / STAR_SPAN)
    lord_index = star % 9
    frac = (lon - star * STAR_SPAN) / STAR_SPAN
    lords = [DASHA_ORDER[lord_index]]
    for _ in range(depth - 1):
        acc = 0.0
        for step in range(9):
            idx = (lord_index + step) % 9
            width = DASHA_YEARS[DASHA_ORDER[idx]] / 120.0
            if frac < acc + width or step == 8:
                frac = (frac - acc) / width
                lord_index = idx
                break
            acc += width
        lords.append(DASHA_ORDER[lord_index])
    return lords


def describe(lon):
    """Everything KP says about one longitude."""
    lon %= 360.0
    sign = int(lon / 30)
    star = int(lon / STAR_SPAN)
    star_lord, sub_lord, ssub_lord = sub_chain(lon)
    return {"lon": lon, "sign": sign, "sign_name": SIGNS[sign], "deg": lon - sign * 30,
            "star": star, "star_name": STARS[star],
            "pada": int((lon - star * STAR_SPAN) / (STAR_SPAN / 4)) + 1,
            "sign_lord": SIGN_LORDS[sign], "star_lord": star_lord,
            "sub_lord": sub_lord, "ssub_lord": ssub_lord}


def dms(value):
    seconds = int(round(value * 3600))
    return "%02d°%02d'%02d\"" % (seconds // 3600, seconds // 60 % 60, seconds % 60)


@lru_cache(maxsize=1)
def horary_table():
    """The 249 sign-star-sub divisions used for KP horary numbers."""
    rows = []
    start = 0.0
    for star in range(27):
        first = star % 9
        for step in range(9):
            lord = DASHA_ORDER[(first + step) % 9]
            end = start + STAR_SPAN * DASHA_YEARS[lord] / 120.0
            pieces = [start]
            boundary = (int(start / 30 + 1e-7) + 1) * 30.0
            if start + 1e-7 < boundary < end - 1e-7:
                pieces.append(boundary)
            pieces.append(end)
            for a, b in zip(pieces, pieces[1:]):
                rows.append({"number": len(rows) + 1, "from": a, "to": b,
                             "sign": int((a + 1e-7) / 30) % 12, "star": star,
                             "star_lord": DASHA_ORDER[first], "sub_lord": lord})
            start = end
    return rows


def horary_number_of(lon):
    lon %= 360.0
    for row in horary_table():
        if row["from"] - 1e-9 <= lon < row["to"] - 1e-9:
            return row["number"]
    return 249
