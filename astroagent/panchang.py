"""Daily Panchangam: the five limbs with their end times, sunrise/sunset, lunar month, year,
Rahu kalam and other periods of the day, Hora, and the person's Tarabalam / Chandrabalam.

Panchangam uses the Lahiri (Chitrapaksha) ayanamsa, the Indian national standard; KP charts keep
their own KP ayanamsa.  The day runs from sunrise to the next sunrise.
"""
import math
from datetime import datetime, timedelta, timezone

from . import chart as charts
from . import ephem, houses, kp

TITHIS = ("Pratipada", "Dwitiya", "Tritiya", "Chaturthi", "Panchami", "Shashthi", "Saptami", "Ashtami",
          "Navami", "Dashami", "Ekadashi", "Dwadashi", "Trayodashi", "Chaturdashi")
YOGAS = ("Vishkambha", "Priti", "Ayushman", "Saubhagya", "Shobhana", "Atiganda", "Sukarma", "Dhriti",
         "Shula", "Ganda", "Vriddhi", "Dhruva", "Vyaghata", "Harshana", "Vajra", "Siddhi", "Vyatipata",
         "Variyan", "Parigha", "Shiva", "Siddha", "Sadhya", "Shubha", "Shukla", "Brahma", "Indra", "Vaidhriti")
KARANAS_MOVING = ("Bava", "Balava", "Kaulava", "Taitila", "Gara", "Vanija", "Vishti (Bhadra)")
MONTHS = ("Chaitra", "Vaishakha", "Jyeshtha", "Ashadha", "Shravana", "Bhadrapada", "Ashwayuja",
          "Kartika", "Margashira", "Pushya", "Magha", "Phalguna")
RITUS = ("Vasanta (spring)", "Grishma (summer)", "Varsha (monsoon)", "Sharad (autumn)",
         "Hemanta (pre-winter)", "Shishira (winter)")
WEEKDAYS = ("Somavara (Monday)", "Mangalavara (Tuesday)", "Budhavara (Wednesday)", "Guruvara (Thursday)",
            "Shukravara (Friday)", "Shanivara (Saturday)", "Ravivara (Sunday)")
SAMVATSARAS = (
    "Prabhava", "Vibhava", "Shukla", "Pramoda", "Prajapati", "Angirasa", "Shrimukha", "Bhava", "Yuva",
    "Dhatu", "Ishvara", "Bahudhanya", "Pramathi", "Vikrama", "Vrisha", "Chitrabhanu", "Svabhanu", "Tarana",
    "Parthiva", "Vyaya", "Sarvajit", "Sarvadhari", "Virodhi", "Vikriti", "Khara", "Nandana", "Vijaya",
    "Jaya", "Manmatha", "Durmukhi", "Hevilambi", "Vilambi", "Vikari", "Sharvari", "Plava", "Shubhakrit",
    "Shobhakrit", "Krodhi", "Vishvavasu", "Parabhava", "Plavanga", "Kilaka", "Saumya", "Sadharana",
    "Virodhikrit", "Paridhavi", "Pramadicha", "Ananda", "Rakshasa", "Nala", "Pingala", "Kalayukti",
    "Siddharthi", "Raudri", "Durmati", "Dundubhi", "Rudhirodgari", "Raktakshi", "Krodhana", "Akshaya")
TARAS = (("Janma", "mixed: your own star, take care with new starts"), ("Sampat", "good: wealth and gains"),
         ("Vipat", "unfavourable: obstacles"), ("Kshema", "good: well-being"),
         ("Pratyak", "unfavourable: opposition"), ("Sadhana", "good: achievement"),
         ("Naidhana", "unfavourable: avoid important starts"), ("Mitra", "good: friendly"),
         ("Parama Mitra", "very good: most friendly"))
GOOD_CHANDRA = (1, 3, 6, 7, 10, 11)
# Monday first, like kp.WEEKDAY_LORDS; each value is the 1-based eighth of daytime
RAHU = (2, 7, 5, 6, 4, 3, 8)
YAMAGANDA = (4, 3, 2, 1, 7, 6, 5)
GULIKA = (6, 5, 4, 3, 2, 1, 7)
# Durmuhurtam: (day muhurtas, night muhurtas), 1-based of 15
DURMUHURTA = (((9, 12), ()), ((4,), (7,)), ((8,), ()), ((6, 12), ()), ((4, 9), ()), ((1, 2), ()), ((14,), ()))
CHALDEAN = ("Sa", "Ju", "Ma", "Su", "Ve", "Me", "Mo")

LAHIRI_T0 = 2435553.5          # 1956 March 21, the epoch of the official Lahiri value
LAHIRI_AT_T0 = 23.245524743


def lahiri(jd):
    t, t0 = ephem.centuries_tt(jd), (LAHIRI_T0 - ephem.J2000) / 36525.0

    def precession(c):
        return (5028.796195 * c + 1.1054348 * c * c) / 3600.0

    return LAHIRI_AT_T0 + precession(t) - precession(t0)


def sun_moon(jd):
    """Sidereal (Lahiri) Sun and Moon longitudes."""
    ay = lahiri(jd)
    return (ephem.longitude("Su", jd) - ay) % 360, (ephem.longitude("Mo", jd) - ay) % 360


def _elongation(jd):
    s, m = sun_moon(jd)
    return (m - s) % 360


def _moon(jd):
    return sun_moon(jd)[1]


def _yoga(jd):
    s, m = sun_moon(jd)
    return (s + m) % 360


def _crossing(func, jd0, span, size, limit):
    """First time after jd0 when func(jd) crosses the next multiple of `size` (all in degrees)."""
    start = func(jd0)
    target = (math.floor(start / size) + 1) * size
    progress = lambda jd: (func(jd) - start) % 360   # noqa: E731
    need = target - start
    lo, hi = jd0, jd0
    while progress(hi) < need:
        lo, hi = hi, hi + span
        if hi - jd0 > limit:
            return None
    for _ in range(50):
        mid = (lo + hi) / 2
        if progress(mid) < need:
            lo = mid
        else:
            hi = mid
    return hi


def _sun_event(day, lat, lon, rising):
    """Sunrise or sunset (Julian day) on a local calendar date (aware datetime at local midnight)."""
    guess = day.replace(hour=6 if rising else 18)
    jd = charts.to_julian(guess.astimezone(timezone.utc))
    for _ in range(5):
        t = ephem.centuries_tt(jd)
        lam = math.radians(ephem.longitude("Su", jd)) + ephem.nutation(t)[0]
        eps = houses.true_obliquity(jd)
        ra = math.degrees(math.atan2(math.sin(lam) * math.cos(eps), math.cos(lam))) % 360
        dec = math.asin(math.sin(eps) * math.sin(lam))
        phi = math.radians(lat)
        cos_h = (math.sin(math.radians(-0.833)) - math.sin(phi) * math.sin(dec)) / (math.cos(phi) * math.cos(dec))
        if abs(cos_h) > 1:
            return None
        h = math.degrees(math.acos(cos_h))
        target = (ra - h) % 360 if rising else (ra + h) % 360
        local = (houses.sidereal_time(jd) + lon) % 360
        jd += ((target - local + 180) % 360 - 180) / 360.98565
    return jd


def _new_moon_before(jd):
    """The new moon (elongation 0) at or before jd."""
    e = _elongation(jd)
    guess = jd - e / 12.19
    lo, hi = guess - 1.5, guess + 1.5
    for _ in range(60):
        mid = (lo + hi) / 2
        if (_elongation(mid) + 180) % 360 - 180 < 0:
            lo = mid
        else:
            hi = mid
    return hi if hi <= jd + 1e-9 else _new_moon_before(jd - 25)


def _clock(jd, tz, date=None):
    """12-hour clock time; adds the date when it falls on another calendar day than `date`."""
    moment = (charts.from_julian(jd) + timedelta(seconds=30)).astimezone(tz)  # nearest minute
    text = moment.strftime("%I:%M %p").lstrip("0")
    if date and moment.strftime("%Y-%m-%d") != date:
        text += moment.strftime(", %b %d")
    return text


def _span(name, a, b, tz, date=None, **extra):
    return dict({"name": name, "start": _clock(a, tz, date), "end": _clock(b, tz, date), "start_jd": a, "end_jd": b}, **extra)


def _tithi_name(index):
    paksha = "Shukla" if index < 15 else "Krishna"
    n = index % 15
    if n == 14:
        return paksha, "Purnima" if index == 14 else "Amavasya"
    return paksha, TITHIS[n]


def _karana_name(index):
    if index == 0:
        return "Kimstughna"
    if index >= 57:
        return ("Shakuni", "Chatushpada", "Naga")[index - 57]
    return KARANAS_MOVING[(index - 1) % 7]


def _sequence(func, size, names, jd0, jd1, tz, span, date):
    """Every element (tithi, star, ...) running between jd0 and jd1, with start and end times."""
    out, jd = [], jd0
    index = int(func(jd0) // size)
    begun = None
    while jd < jd1:
        end = _crossing(func, jd, span, size, 3.5)
        entry = {"index": index, "name": names(index), "until_jd": end,
                 "until": _clock(end, tz, date) if end else "", "since_jd": begun}
        out.append(entry)
        if end is None:
            break
        begun, jd, index = end, end + 1e-7, (index + 1) % int(round(360 / size))
    return out


def compute(date, lat, lon, tz_name, birth=None):
    """Panchangam for a local calendar date (YYYY-MM-DD) at a place."""
    tz = charts.zone(tz_name)
    y, m, d = (int(x) for x in date.split("-"))
    day = datetime(y, m, d, tzinfo=tz)
    lat, lon = float(lat), float(lon)
    rise = _sun_event(day, lat, lon, True)
    sset = _sun_event(day, lat, lon, False)
    rise2 = _sun_event(day + timedelta(days=1), lat, lon, True)
    polar = rise is None or sset is None or rise2 is None
    if polar:  # midnight sun or polar night: use 6 am - 6 pm so the limbs can still be shown
        rise = charts.to_julian(day.replace(hour=6).astimezone(timezone.utc))
        sset = rise + 0.5
        rise2 = rise + 1.0
    weekday = charts.from_julian(rise).astimezone(tz).weekday()

    def tithi_label(i):
        paksha, name = _tithi_name(i % 30)
        return "%s %s" % (paksha, name)

    tithis = _sequence(_elongation, 12.0, tithi_label, rise, rise2, tz, 0.25, date)
    stars = _sequence(_moon, 360 / 27, lambda i: kp.STARS[i % 27], rise, rise2, tz, 0.25, date)
    yogas = _sequence(_yoga, 360 / 27, lambda i: YOGAS[i % 27], rise, rise2, tz, 0.25, date)
    karanas = _sequence(_elongation, 6.0, lambda i: _karana_name(i % 60), rise, rise2, tz, 0.125, date)
    for s in stars:
        s["lord"] = kp.DASHA_ORDER[s["index"] % 9]
    sun, moon = sun_moon(rise)
    for s in stars:
        when = rise if s["since_jd"] is None else s["since_jd"] + 1e-6
        s["pada"] = int(((_moon(when) % (360 / 27)) // (360 / 108))) + 1

    # lunar month (amanta: new moon to new moon) and year
    new1 = _new_moon_before(rise)
    new2 = _crossing(_elongation, new1 + 1, 0.5, 360.0, 40)  # the next new moon
    s1 = int(sun_moon(new1)[0] // 30)
    s2 = int(sun_moon(new2)[0] // 30)
    month_index = (s1 + 1) % 12
    adhika = s1 == s2
    tithi_now = int(_elongation(rise) // 12)
    purnimanta = month_index if tithi_now < 15 else (month_index + 1) % 12
    shaka = y - 79 if month_index >= 9 and m <= 4 else y - 78
    samvatsara = SAMVATSARAS[(shaka + 11) % 60]
    ayana = "Uttarayana" if sun >= 270 or sun < 90 else "Dakshinayana"

    day_len, night_len = sset - rise, rise2 - sset
    part = day_len / 8

    def eighth(n, label, kind):
        return _span(label, rise + (n - 1) * part, rise + n * part, tz, kind=kind)

    periods = [eighth(RAHU[weekday], "Rahu Kalam", "bad"), eighth(YAMAGANDA[weekday], "Yamagandam", "bad"),
               eighth(GULIKA[weekday], "Gulika Kalam", "bad")]
    muhurta = day_len / 15
    abhijit = _span("Abhijit Muhurta", rise + 7 * muhurta, rise + 8 * muhurta, tz, kind="good",
                    note="Not used on Wednesdays." if weekday == 2 else "")
    periods.append(abhijit)
    days, nights = DURMUHURTA[weekday]
    for n in days:
        periods.append(_span("Durmuhurtam", rise + (n - 1) * muhurta, rise + n * muhurta, tz, kind="bad"))
    for n in nights:
        nm = night_len / 15
        periods.append(_span("Durmuhurtam (night)", sset + (n - 1) * nm, sset + n * nm, tz, date, kind="bad"))
    periods.sort(key=lambda p: p["start_jd"])

    lord = kp.WEEKDAY_LORDS[weekday]
    start = CHALDEAN.index(lord)
    horas = []
    for i in range(24):
        a = rise + i * day_len / 12 if i < 12 else sset + (i - 12) * night_len / 12
        b = a + (day_len if i < 12 else night_len) / 12
        horas.append(_span(kp.NAMES[CHALDEAN[(start + i) % 7]], a, b, tz, date, planet=CHALDEAN[(start + i) % 7],
                           night=i >= 12))

    out = {"date": date, "place": {"lat": lat, "lon": lon, "tz": tz_name}, "polar": polar,
           "sunrise": _clock(rise, tz), "sunset": _clock(sset, tz), "next_sunrise": _clock(rise2, tz, date),
           "sunrise_jd": rise, "sunset_jd": sset, "next_sunrise_jd": rise2,
           "vara": WEEKDAYS[weekday], "vara_lord": lord,
           "tithi": tithis, "nakshatra": stars, "yoga": yogas, "karana": karanas,
           "sun_sign": kp.SIGNS[int(sun // 30)], "moon_sign": kp.SIGNS[int(moon // 30)],
           "masa": ("Adhika " if adhika else "") + MONTHS[month_index], "masa_purnimanta": MONTHS[purnimanta],
           "paksha": "Shukla" if tithi_now < 15 else "Krishna",
           "samvatsara": samvatsara, "shaka": shaka, "vikram": shaka + 135,
           "ayana": ayana, "ritu": RITUS[month_index // 2],
           "periods": periods, "horas": horas, "ayanamsa": "Lahiri %s" % kp.dms(lahiri(rise))}
    if birth:
        out["personal"] = personal(birth, stars, moon)
    return out


def personal(birth, stars, moon_lon):
    """Tarabalam for each star of the day and Chandrabalam, from the natal Moon."""
    natal = birth["planets"]["Mo"]
    taras = []
    for s in stars:
        n = (s["index"] - natal["star"]) % 27
        name, meaning = TARAS[n % 9]
        taras.append({"star": s["name"], "until": s["until"], "tara": name, "meaning": meaning,
                      "good": not meaning.startswith(("unfavourable", "mixed"))})
    house = (int(moon_lon // 30) - natal["sign"]) % 12 + 1
    return {"birth_star": natal["star_name"], "birth_sign": natal["sign_name"], "taras": taras,
            "chandra_house": house, "chandrabalam": house in GOOD_CHANDRA}
