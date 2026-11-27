"""Offline place search (GeoNames cities with 500+ people)."""
import unicodedata
from functools import lru_cache


def _fold(text):
    return "".join(c for c in unicodedata.normalize("NFKD", text.lower()) if not unicodedata.combining(c))


@lru_cache(maxsize=1)
def _index():
    import geonamescache
    cache = geonamescache.GeonamesCache(min_city_population=500)
    countries = {code: c["name"] for code, c in cache.get_countries().items()}
    rows = []
    for city in cache.get_cities().values():
        aliases = city.get("alternatenames") or []
        if isinstance(aliases, str):
            aliases = aliases.split(",")
        rows.append((_fold(city["name"]), {_fold(a) for a in aliases}, {
            "name": city["name"], "country": countries.get(city["countrycode"], city["countrycode"]),
            "region": city.get("admin1code", ""), "lat": round(float(city["latitude"]), 4),
            "lon": round(float(city["longitude"]), 4), "tz": city["timezone"],
            "population": city.get("population", 0)}))
    rows.sort(key=lambda r: -r[2]["population"])
    return rows


def search(query, limit=10):
    parts = [p.strip() for p in _fold(query or "").split(",") if p.strip()]
    if not parts or len(parts[0]) < 2:
        return []
    word = parts[0]
    exact, prefix, alias = [], [], []
    for name, aliases, info in _index():
        if len(parts) > 1 and parts[-1] not in _fold(info["country"]):
            continue
        if name == word:
            exact.append(info)
        elif name.startswith(word):
            prefix.append(info)
        elif word in aliases:
            alias.append(info)
        if len(exact) >= limit:
            break
    return (exact + alias[:5] + prefix)[:limit]
