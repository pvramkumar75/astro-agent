"""Start Astro Agent:  python -m astroagent  [--port 7719] [--no-browser]
Import rules:         python -m astroagent --import-rules "Prediction ToolKit.xlsx"
"""
import argparse
import sys
import threading
import webbrowser

from . import __version__, rulebook, server


def main(argv=None):
    parser = argparse.ArgumentParser(prog="astroagent", description="KP astrology agent")
    parser.add_argument("--port", type=int, default=7719)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--import-rules", metavar="XLSX", help="load the Prediction ToolKit workbook")
    parser.add_argument("--version", action="version", version=__version__)
    args = parser.parse_args(argv)
    if args.import_rules:
        counts = rulebook.import_workbook(args.import_rules)
        print("Rule book loaded:", ", ".join("%d %s" % (v, k.replace("_", " ")) for k, v in counts.items()))
        return
    httpd = server.create(args.port)
    url = "http://127.0.0.1:%d/" % httpd.server_address[1]
    print("Astro Agent %s is running at %s" % (__version__, url), flush=True)
    print("Keep this window open while you use it. Press Ctrl+C to stop.", flush=True)
    if not args.no_browser:
        threading.Timer(0.8, webbrowser.open, (url,)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    sys.exit(main())
