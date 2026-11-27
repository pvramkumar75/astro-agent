"""Sidereal time, ascendant and Placidus house cusps."""
import math

from . import ephem


def sidereal_time(jd_ut):
    """Greenwich apparent sidereal time in degrees."""
    t = ephem.centuries_tt(jd_ut)
    era = 360.0 * (0.7790572732640 + 1.00273781191135448 * (jd_ut - ephem.J2000))
    gmst = era + (0.014506 + 4612.156534 * t + 1.3915817 * t * t - 0.00000044 * t ** 3) / 3600.0
    dpsi, _ = ephem.nutation(t)
    return (gmst + math.degrees(dpsi * math.cos(ephem.mean_obliquity(t)))) % 360.0


def true_obliquity(jd_ut):
    t = ephem.centuries_tt(jd_ut)
    return ephem.mean_obliquity(t) + ephem.nutation(t)[1]


def _ecliptic_from_ra(ra, eps):
    return math.degrees(math.atan2(math.sin(ra), math.cos(ra) * math.cos(eps))) % 360.0


def ascendant(ramc, lat, eps):
    r, p = math.radians(ramc), math.radians(lat)
    y = math.cos(r)
    x = -(math.sin(r) * math.cos(eps) + math.tan(p) * math.sin(eps))
    return math.degrees(math.atan2(y, x)) % 360.0


def _placidus_cusp(ramc, lat, eps, house):
    offset = {11: 30, 12: 60, 2: 120, 3: 150}[house]
    ra = ramc + offset
    for _ in range(60):
        lam = math.radians(_ecliptic_from_ra(math.radians(ra), eps))
        dec = math.asin(math.sin(eps) * math.sin(lam))
        ad = math.degrees(math.asin(max(-1.0, min(1.0, math.tan(math.radians(lat)) * math.tan(dec)))))
        if house == 11:
            new = ramc + (90 + ad) / 3.0
        elif house == 12:
            new = ramc + 2 * (90 + ad) / 3.0
        elif house == 2:
            new = ramc + 180 - 2 * (90 - ad) / 3.0
        else:
            new = ramc + 180 - (90 - ad) / 3.0
        if abs(new - ra) < 1e-9:
            ra = new
            break
        ra = new
    return _ecliptic_from_ra(math.radians(ra), eps)


def cusps_from_ramc(ramc, lat, eps):
    """Twelve tropical (true equinox) cusps and a note if Placidus is undefined."""
    asc = ascendant(ramc, lat, eps)
    mc = _ecliptic_from_ra(math.radians(ramc), eps)
    cusps = [0.0] * 13
    note = None
    cusps[1], cusps[10] = asc, mc
    if abs(lat) < 90 - math.degrees(eps) - 0.1:
        for h in (11, 12, 2, 3):
            cusps[h] = _placidus_cusp(ramc, lat, eps, h)
    else:
        note = "Placidus houses are undefined inside the polar circle; Porphyry houses were used."
        if (asc - mc) % 360 > 180:
            asc = (asc + 180) % 360
            cusps[1] = asc
        q1 = (asc - mc) % 360
        q2 = (mc + 180 - asc) % 360
        cusps[11], cusps[12] = mc + q1 / 3, mc + 2 * q1 / 3
        cusps[2], cusps[3] = asc + q2 / 3, asc + 2 * q2 / 3
    for h in (1, 2, 3, 10, 11, 12):
        cusps[h] %= 360
        cusps[(h + 5) % 12 + 1] = (cusps[h] + 180) % 360
    return cusps[1:], note


def tropical_cusps(jd_ut, lat, lon):
    ramc = (sidereal_time(jd_ut) + lon) % 360
    return cusps_from_ramc(ramc, lat, true_obliquity(jd_ut))


def ramc_for_ascendant(target, lat, eps):
    """RAMC at which the given tropical degree rises (used for horary charts)."""
    def diff(r):
        return (ascendant(r, lat, eps) - target + 180) % 360 - 180

    prev_r, prev = 0.0, diff(0.0)
    for step in range(1, 1441):
        r = step * 0.25
        cur = diff(r)
        if prev <= 0 <= cur and cur - prev < 180:
            lo, hi = prev_r, r
            for _ in range(60):
                mid = (lo + hi) / 2
                if diff(mid) <= 0:
                    lo = mid
                else:
                    hi = mid
            return lo % 360
        prev_r, prev = r, cur
    raise ValueError("This horary ascendant cannot rise at this latitude")
