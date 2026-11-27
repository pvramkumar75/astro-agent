"""Apparent geocentric planet positions from JPL DE440, in pure Python.

All longitudes are tropical, referred to the MEAN equinox of date.  Nutation
is returned separately so houses (true equinox) and sidereal positions (mean
equinox minus ayanamsa) can both be built from the same numbers.
"""
import json
import math
import struct
from functools import lru_cache
from pathlib import Path

DATA_FILE = Path(__file__).parent / "data" / "de440_1900_2100.bin"
J2000 = 2451545.0
C_KM_S = 299792.458
ARCSEC = math.pi / (180.0 * 3600.0)

# NAIF id of each body (barycentres are indistinguishable from the planet here)
BODY_IDS = {"Su": 10, "Mo": 301, "Me": 1, "Ve": 2, "Ma": 4, "Ju": 5, "Sa": 6,
            "Ur": 7, "Ne": 8, "Pl": 9}


class Kernel:
    def __init__(self, path=DATA_FILE):
        self.buf = Path(path).read_bytes()
        if self.buf[:6] != b"AEPH1\n":
            raise ValueError("Ephemeris file is damaged: %s" % path)
        size = struct.unpack_from("<I", self.buf, 6)[0]
        meta = json.loads(self.buf[10:10 + size])
        self.head = meta["head"]
        self.base = 10 + size
        self.segments = {s["target"]: s for s in meta["segments"]}

    def state(self, target, et):
        """Position (km) and velocity (km/s) of target relative to its centre."""
        seg = self.segments[target]
        index = int((et - seg["init"]) // seg["intlen"])
        if not 0 <= index < seg["n"]:
            raise ValueError("Date is outside the supported range 1900-2100")
        head, ncoef = self.head, seg["ncoef"]
        part = head * 8 + (ncoef - head) * 4
        off = self.base + seg["offset"] + index * part * 3
        radius = seg["intlen"] / 2.0
        x = (et - (seg["init"] + index * seg["intlen"] + radius)) / radius
        t, dt = [1.0, x], [0.0, 1.0]
        for k in range(2, ncoef):
            t.append(2 * x * t[k - 1] - t[k - 2])
            dt.append(2 * t[k - 1] + 2 * x * dt[k - 1] - dt[k - 2])
        pos, vel = [], []
        for axis in range(3):
            start = off + axis * part
            coeffs = (struct.unpack_from("<%dd" % head, self.buf, start)
                      + struct.unpack_from("<%df" % (ncoef - head), self.buf, start + head * 8))
            pos.append(sum(c * v for c, v in zip(coeffs, t)))
            vel.append(sum(c * v for c, v in zip(coeffs, dt)) / radius)
        return pos, vel

    def barycentric(self, body, et):
        """State relative to the solar-system barycentre."""
        if body in (301, 399):
            p1, v1 = self.state(3, et)
            p2, v2 = self.state(body, et)
            return [a + b for a, b in zip(p1, p2)], [a + b for a, b in zip(v1, v2)]
        return self.state(body, et)


@lru_cache(maxsize=1)
def kernel():
    return Kernel()


def delta_t(jd_ut):
    """TT - UT1 in seconds (observed values, then a gentle extrapolation)."""
    year = 2000.0 + (jd_ut - J2000) / 365.25
    table = [(1900, -2.8), (1910, 10.4), (1920, 21.2), (1930, 24.0), (1940, 24.3),
             (1950, 29.1), (1955, 31.1), (1960, 33.2), (1965, 35.7), (1970, 40.2),
             (1975, 45.5), (1980, 50.5), (1985, 54.3), (1990, 56.9), (1995, 60.8),
             (2000, 63.8), (2005, 64.7), (2010, 66.1), (2015, 67.7), (2020, 69.4),
             (2023, 69.2), (2026, 69.1), (2035, 70.5), (2050, 75.0), (2075, 95.0),
             (2101, 130.0)]
    if year <= table[0][0]:
        return table[0][1]
    for (y0, v0), (y1, v1) in zip(table, table[1:]):
        if year <= y1:
            return v0 + (v1 - v0) * (year - y0) / (y1 - y0)
    return table[-1][1]


def centuries_tt(jd_ut):
    return (jd_ut + delta_t(jd_ut) / 86400.0 - J2000) / 36525.0


def mean_obliquity(t):
    """Mean obliquity of the ecliptic in radians (IAU 2006)."""
    return (84381.406 - 46.836769 * t - 0.0001831 * t * t + 0.0020034 * t ** 3) * ARCSEC


# Multipliers of D, M, M', F, Omega; then dpsi (0.0001") and deps (0.0001")
_NUTATION = (
    (0, 0, 0, 0, 1, -171996, -174.2, 92025, 8.9), (-2, 0, 0, 2, 2, -13187, -1.6, 5736, -3.1),
    (0, 0, 0, 2, 2, -2274, -0.2, 977, -0.5), (0, 0, 0, 0, 2, 2062, 0.2, -895, 0.5),
    (0, 1, 0, 0, 0, 1426, -3.4, 54, -0.1), (0, 0, 1, 0, 0, 712, 0.1, -7, 0),
    (-2, 1, 0, 2, 2, -517, 1.2, 224, -0.6), (0, 0, 0, 2, 1, -386, -0.4, 200, 0),
    (0, 0, 1, 2, 2, -301, 0, 129, -0.1), (-2, -1, 0, 2, 2, 217, -0.5, -95, 0.3),
    (-2, 0, 1, 0, 0, -158, 0, 0, 0), (-2, 0, 0, 2, 1, 129, 0.1, -70, 0),
    (0, 0, -1, 2, 2, 123, 0, -53, 0), (2, 0, 0, 0, 0, 63, 0, 0, 0),
    (0, 0, 1, 0, 1, 63, 0.1, -33, 0), (2, 0, -1, 2, 2, -59, 0, 26, 0),
    (0, 0, -1, 0, 1, -58, -0.1, 32, 0), (0, 0, 1, 2, 1, -51, 0, 27, 0),
    (-2, 0, 2, 0, 0, 48, 0, 0, 0), (0, 0, -2, 2, 1, 46, 0, -24, 0),
    (2, 0, 0, 2, 2, -38, 0, 16, 0), (0, 0, 2, 2, 2, -31, 0, 13, 0),
    (0, 0, 2, 0, 0, 29, 0, 0, 0), (-2, 0, 1, 2, 2, 29, 0, -12, 0),
    (0, 0, 0, 2, 0, 26, 0, 0, 0),
)


@lru_cache(maxsize=4096)
def nutation(t):
    """(delta psi, delta epsilon) in radians."""
    args = [math.radians(v) for v in (
        297.85036 + 445267.111480 * t - 0.0019142 * t * t + t ** 3 / 189474,
        357.52772 + 35999.050340 * t - 0.0001603 * t * t - t ** 3 / 300000,
        134.96298 + 477198.867398 * t + 0.0086972 * t * t + t ** 3 / 56250,
        93.27191 + 483202.017538 * t - 0.0036825 * t * t + t ** 3 / 327270,
        125.04452 - 1934.136261 * t + 0.0020708 * t * t + t ** 3 / 450000)]
    psi = eps = 0.0
    for row in _NUTATION:
        a = sum(m * v for m, v in zip(row[:5], args))
        psi += (row[5] + row[6] * t) * math.sin(a)
        eps += (row[7] + row[8] * t) * math.cos(a)
    return psi * 1e-4 * ARCSEC, eps * 1e-4 * ARCSEC


def _precess(v, t):
    """Rotate a J2000 equatorial vector to the mean equator and equinox of date."""
    zeta = (2.650545 + 2306.083227 * t + 0.2988499 * t * t + 0.01801828 * t ** 3) * ARCSEC
    z = (-2.650545 + 2306.077181 * t + 1.0927348 * t * t + 0.01826837 * t ** 3) * ARCSEC
    theta = (2004.191903 * t - 0.4294934 * t * t - 0.04182264 * t ** 3) * ARCSEC
    x, y, w = v
    x, y = (x * math.cos(zeta) - y * math.sin(zeta), x * math.sin(zeta) + y * math.cos(zeta))
    x, w = (x * math.cos(theta) - w * math.sin(theta), x * math.sin(theta) + w * math.cos(theta))
    x, y = (x * math.cos(z) - y * math.sin(z), x * math.sin(z) + y * math.cos(z))
    return x, y, w


def longitude(body, jd_ut):
    """Apparent ecliptic longitude (degrees) on the mean equinox of date."""
    t = centuries_tt(jd_ut)
    et = t * 36525.0 * 86400.0
    k = kernel()
    earth, earth_vel = k.barycentric(399, et)
    light = 0.0
    for _ in range(3):
        target, _vel = k.barycentric(BODY_IDS[body], et - light)
        rel = [a - b for a, b in zip(target, earth)]
        dist = math.sqrt(sum(c * c for c in rel))
        light = dist / C_KM_S
    # annual aberration
    unit = [c / dist + v / C_KM_S for c, v in zip(rel, earth_vel)]
    x, y, z = _precess(unit, t)
    eps = mean_obliquity(t)
    ecl_y = y * math.cos(eps) + z * math.sin(eps)
    return math.degrees(math.atan2(ecl_y, x)) % 360.0


def mean_node(jd_ut):
    """Mean ascending node of the Moon (Rahu), mean equinox of date."""
    t = centuries_tt(jd_ut)
    return (125.0445479 - 1934.1362891 * t + 0.0020754 * t * t
            + t ** 3 / 467441.0 - t ** 4 / 60616000.0) % 360.0


def speed(body, jd_ut, step=0.5):
    """Daily motion in degrees; negative means retrograde."""
    if body in ("Ra", "Ke"):
        a, b = mean_node(jd_ut - step), mean_node(jd_ut + step)
    else:
        a, b = longitude(body, jd_ut - step), longitude(body, jd_ut + step)
    return ((b - a + 180.0) % 360.0 - 180.0) / (2 * step)
