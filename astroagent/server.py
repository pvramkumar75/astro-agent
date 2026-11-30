"""Local web server.  It listens on this computer only."""
import base64
import binascii
import io
import json
import secrets
import re
import threading
import traceback
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from . import (__version__, agent, ai, chart as charts, config, dasha, documents, extras, paths, places,
               panchang, predict, rectify, report, rulebook, service, svg, timing, updates)

WEB = paths.PACKAGE / "web"
STATIC = {"app.js": "text/javascript", "classical.js": "text/javascript", "systems.js": "text/javascript",
          "icons.js": "text/javascript", "app.css": "text/css", "report.css": "text/css"}
MAX_BODY = 90 * 1024 * 1024
TOKEN = secrets.token_urlsafe(24)
DOCUMENTS = {}  # uploads stay in memory and disappear when the agent stops
JOBS = {}
LOCK = threading.Lock()


class Problem(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def _details(body):
    d = body.get("details") or {}
    missing = [k for k in ("date", "time", "tz", "lat", "lon") if str(d.get(k, "")).strip() == ""]
    if missing:
        raise Problem("Please fill in: %s." % ", ".join(missing))
    return {k: d.get(k) for k in ("name", "gender", "date", "time", "tz", "lat", "lon", "place",
                                  "kind", "horary_number")}


def _book():
    book = rulebook.load()
    if not book:
        raise Problem("Load the rule book first.")
    return book


def _blob(item):
    try:
        return base64.b64decode(item["data"], validate=True)
    except (KeyError, TypeError, binascii.Error):
        raise Problem("The upload was damaged. Please try again.")


def api_status(_body):
    return {"version": __version__, "rulebook": rulebook.status(), "ai": ai.public_settings(),
            "pdf": bool(report.find_browser()), "update": updates.status()}


def api_update_check(_body):
    updates.check(force=True)
    return updates.status()


def api_update_settings(body):
    data = config.load()
    data["update_check"] = bool(body.get("enabled"))
    config.save(data)
    return updates.status()


def api_update_run(_body):
    updates.run_update()
    # step aside so the installer can replace the files; it starts the new version itself
    threading.Timer(4.0, lambda: SERVER and SERVER.shutdown()).start()
    return {"started": True}


def api_chart(body):
    return service.analyse(_details(body), body.get("options"))


def api_periods(body):
    book = _book()
    matter = predict.find_matter(book, body.get("matter"))
    if not matter:
        raise Problem("Unknown rule.")
    details = _details(body)
    chart = charts.build(details)
    base = int((body.get("options") or {}).get("relation") or 1)
    jd = service.now_jd()
    running = [p["lords"][-1] for p in dasha.running(chart, jd, 4)]
    return {"periods": predict.event_periods(chart, book, matter, jd, years=20, limit=8, base=base),
            "algorithm": predict.algorithm(chart, matter, running, base)}


def api_timing(body):
    book = _book()
    matter = predict.find_matter(book, body.get("matter"))
    if not matter:
        raise Problem("Choose a matter.")
    details = _details(body)
    birth = charts.build(details)
    moment = service.moment_chart(details, body.get("query"))
    base = int((body.get("options") or {}).get("relation") or 1)
    result = timing.time_of_event(birth, moment, book, matter, base)
    result["btr"] = timing.birth_time_check(birth, moment)
    result["moment_svg"] = svg.draw(moment, "Question time")
    return result


def api_ruling(body):
    details = _details(body)
    birth = charts.build(details)
    moment = service.moment_chart(details, body.get("query"))
    out = {"ruling": timing.ruling_planets(moment, birth), "btr": timing.birth_time_check(birth, moment),
           "svg": svg.draw(moment, "Question time")}
    expected = body.get("expected")
    if expected not in (None, ""):
        out["quantum"] = extras.quantum(moment, float(expected))
    return out


def api_ask(body):
    question = str(body.get("question") or "").strip()
    if not question:
        raise Problem("Type a question.")
    return agent.ask(question[:800], _details(body), body.get("options"), bool(body.get("use_ai")),
                     config.load()["language"])


def api_rectify(body):
    return rectify.rectify(_details(body), body.get("events") or [], body.get("window", 30), body.get("step", 1))


def api_panchang(body):
    birth = None
    d = body.get("details") or {}
    if all(str(d.get(k, "")).strip() for k in ("date", "time", "tz", "lat", "lon")):
        try:
            birth = charts.build(_details(body))
        except ValueError:
            birth = None
    return panchang.compute(str(body.get("date")), body.get("lat"), body.get("lon"), body.get("tz"), birth)


def api_chart_reading(body):
    return agent.chart_reading(_details(body), body.get("options"), config.load()["language"])


def api_cast(body):
    """The bare chart, without predictions (matching, transits)."""
    return {"chart": charts.build(_details(body))}


def api_vision_reading(body):
    return agent.vision_reading(str(body.get("kind") or ""), _blob({"data": body.get("image")}),
                                str(body.get("hand") or ""), config.load()["language"])


def api_event_types(_body):
    return {"types": rectify.event_types()}


def api_places(body):
    return {"places": places.search(body.get("q", ""))}


def api_rulebook(body):
    data = _blob(body)
    try:
        counts = rulebook.import_workbook(io.BytesIO(data))
    except ValueError as error:
        raise Problem(str(error))
    except Exception:
        raise Problem("That file could not be read as an Excel workbook (.xlsx).")
    return {"counts": counts, "rulebook": rulebook.status()}


def api_unlock(body):
    counts = rulebook.unlock(str(body.get("passphrase") or ""))
    return {"counts": counts, "rulebook": rulebook.status()}


def api_settings(body):
    provider = body.get("provider")
    if provider not in (None, "") and provider not in ai.PROVIDERS:
        raise Problem("Unknown provider.")
    config.update(provider, model=body.get("model"), key=body.get("key"), base_url=body.get("base_url"),
                  language=body.get("language"), remove_key=bool(body.get("remove_key")))
    return {"ai": ai.public_settings()}


def api_models(body):
    return {"models": ai.list_models(body.get("provider"))}


def api_test_ai(_body):
    return {"reply": ai.complete("Answer briefly.", "Reply with the single word: ready", max_tokens=2000)[:80]}


def api_documents(body):
    records = []
    for item in (body.get("files") or [])[:12]:
        record = documents.read(str(item.get("name") or "file"), _blob(item), bool(body.get("use_ai")))
        record["details"] = documents.find_details(record["text"]) if record["text"] else {}
        records.append(record)
    found = {}
    for record in records:
        for key, value in record["details"].items():
            found.setdefault(key, value)
    warning = ""
    if body.get("use_ai") and any(r["text"] for r in records):
        try:
            for key, value in documents.ai_details(records).items():
                found.setdefault(key, value)
        except ai.AIError as error:
            warning = str(error)
    if found.get("place") and ("lat" not in found or "tz" not in found):
        matches = places.search(found["place"], 1)
        if matches:
            for key in ("lat", "lon", "tz"):
                found.setdefault(key, matches[0][key])
            found["place_matched"] = "%s, %s" % (matches[0]["name"], matches[0]["country"])
    with LOCK:
        for record in records:
            DOCUMENTS[record["id"]] = record
    return {"documents": [{k: r[k] for k in ("id", "name", "size", "status", "note")}
                          | {"preview": r["text"][:1200], "details": r["details"]} for r in records],
            "found": found, "warning": warning}


def api_forget(body):
    with LOCK:
        DOCUMENTS.pop(body.get("id"), None)
    return {}


def _run_report(job, details, body):
    def progress(message):
        JOBS[job]["message"] = message

    try:
        use_ai = bool(body.get("use_ai"))
        context = str(body.get("notes") or "")[:4000]
        if use_ai and body.get("share_documents"):
            with LOCK:
                chosen = [DOCUMENTS[i] for i in body.get("documents", []) if i in DOCUMENTS]
            share = 5000 // max(1, len(chosen))
            for record in chosen:
                context += "\n\n[Document: %s]\n%s" % (record["name"], record["text"][:share])
        ident = report.create(details, body.get("options"), context, use_ai,
                              config.load()["language"], progress)
        JOBS[job].update(state="done", report=ident, message="Report ready")
    except (ValueError, ai.AIError, Problem) as error:
        JOBS[job].update(state="failed", message=str(error))
    except Exception as error:
        traceback.print_exc()
        JOBS[job].update(state="failed", message="The report failed (%s)." % type(error).__name__)


def api_report(body):
    details = _details(body)
    _book()
    job = uuid.uuid4().hex
    JOBS[job] = {"state": "working", "message": "Starting"}
    threading.Thread(target=_run_report, args=(job, details, body), daemon=True).start()
    return {"job": job}


def api_job(body):
    return JOBS.get(body.get("job")) or {"state": "failed", "message": "Unknown report job."}


ROUTES = {"status": api_status, "chart": api_chart, "periods": api_periods, "timing": api_timing,
          "ruling": api_ruling, "ask": api_ask, "places": api_places, "rulebook": api_rulebook,
          "unlock": api_unlock, "settings": api_settings, "models": api_models, "test-ai": api_test_ai,
          "documents": api_documents, "rectify": api_rectify, "event-types": api_event_types,
          "panchang": api_panchang, "chart-reading": api_chart_reading,
          "cast": api_cast, "vision-reading": api_vision_reading, "forget": api_forget, "report": api_report, "job": api_job,
          "update-check": api_update_check, "update-settings": api_update_settings, "update-run": api_update_run}
SERVER = None


class Handler(BaseHTTPRequestHandler):
    server_version = "AstroAgent"

    def log_message(self, *args):
        pass

    def _send(self, status, body, kind="application/json", extra=None):
        self.send_response(status)
        self.send_header("Content-Type", kind if kind == "application/pdf" else kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if kind == "text/html":
            self.send_header("Content-Security-Policy",
                             "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
                             "frame-ancestors 'none'")
        for key, value in (extra or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status, data):
        self._send(status, json.dumps(data, ensure_ascii=False).encode("utf-8"))

    def _local(self):
        """Refuse requests addressed to any other host name (DNS rebinding)."""
        port = self.server.server_address[1]
        return self.headers.get("Host") in ("127.0.0.1:%d" % port, "localhost:%d" % port)

    def do_GET(self):
        if not self._local():
            return self._json(403, {"error": "Forbidden"})
        url = urlparse(self.path)
        path = url.path.lstrip("/")
        if path == "":
            page = (WEB / "index.html").read_text(encoding="utf-8").replace("__TOKEN__", TOKEN)
            return self._send(200, page.encode("utf-8"), "text/html")
        if path in STATIC:
            return self._send(200, (WEB / path).read_bytes(), STATIC[path])
        found = re.fullmatch(r"report/([0-9a-f]{32})\.(html|pdf)", path)
        if found:
            ident, kind = found.groups()
            if not (paths.reports() / (ident + ".html")).exists():
                return self._json(404, {"error": "No such report."})
            if kind == "html":
                text = (paths.reports() / (ident + ".html")).read_text(encoding="utf-8")
                if "print" not in parse_qs(url.query):
                    return self._send(200, text.encode("utf-8"), "text/html")
                text = text.replace("</body>", "<script src='/print.js'></script></body>")
                return self._send(200, text.encode("utf-8"), "text/html")
            try:
                target = report.to_pdf(ident)
            except Exception as error:
                return self._json(500, {"error": str(error)})
            return self._send(200, target.read_bytes(), "application/pdf",
                              {"Content-Disposition": 'attachment; filename="horoscope-report.pdf"'})
        if path == "print.js":
            return self._send(200, b"window.addEventListener('load',()=>window.print());", "text/javascript")
        return self._json(404, {"error": "Not found"})

    def do_POST(self):
        if not self._local() or not secrets.compare_digest(
                self.headers.get("X-Astro-Token", "").encode(), TOKEN.encode()):
            return self._json(403, {"error": "This page is out of date. Refresh it and try again."})
        name = urlparse(self.path).path.removeprefix("/api/")
        handler = ROUTES.get(name)
        if not handler:
            return self._json(404, {"error": "Not found"})
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if not 0 <= length <= MAX_BODY:
                return self._json(413, {"error": "That upload is too large (60 MB in all)."})
            body = json.loads(self.rfile.read(length) or b"{}")
            if not isinstance(body, dict):
                raise Problem("Bad request.")
            self._json(200, handler(body))
        except Problem as error:
            self._json(error.status, {"error": str(error)})
        except (ValueError, ai.AIError) as error:
            self._json(400, {"error": str(error)})
        except Exception as error:
            traceback.print_exc()
            self._json(500, {"error": "Something went wrong (%s)." % type(error).__name__})


def create(port=7719):
    """Bind to the preferred port, or any free one."""
    global SERVER
    for candidate in (port, port + 1, port + 2, 0):
        try:
            SERVER = Server(("127.0.0.1", candidate), Handler)
            return SERVER
        except OSError:
            continue
    raise OSError("No free port is available.")


class Server(ThreadingHTTPServer):
    """Never share a port with another program (Windows allows that by default)."""
    allow_reuse_address = False
    daemon_threads = True

    def server_bind(self):
        import socket
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()
