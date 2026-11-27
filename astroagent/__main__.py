"""Astro Agent

  astroagent                      open the agent in your browser
  astroagent update               install the newest release
  astroagent version              show the installed version (and whether a newer one exists)
  astroagent --import-rules FILE  load the Prediction ToolKit workbook
  astroagent --port 7719 --no-browser
"""
import argparse
import subprocess
import sys
import threading
import webbrowser

from . import __version__, rulebook, server, updates


def cmd_update():
    if updates.developer_copy():
        print("This is the developer copy (a git folder). Update it with:  git pull")
        return 1
    print("Downloading and installing the latest Astro Agent release...")
    return subprocess.call(updates.update_command())


def cmd_version():
    print("Astro Agent", __version__)
    found = updates.check(force=True)
    if found:
        print("A newer version (%s) is available. Run:  astroagent update" % found["version"])
    return 0


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv[:1] == ["update"]:
        return cmd_update()
    if argv[:1] in (["version"], ["--version"], ["-v"]):
        return cmd_version()
    parser = argparse.ArgumentParser(prog="astroagent", description="KP astrology agent",
                                     epilog="Other commands:  astroagent update  |  astroagent version")
    parser.add_argument("--port", type=int, default=7719)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--import-rules", metavar="XLSX", help="load the Prediction ToolKit workbook")
    args = parser.parse_args(argv)
    if args.import_rules:
        counts = rulebook.import_workbook(args.import_rules)
        print("Rule book loaded:", ", ".join("%d %s" % (v, k.replace("_", " ")) for k, v in counts.items()))
        return 0
    httpd = server.create(args.port)
    url = "http://127.0.0.1:%d/" % httpd.server_address[1]
    print("Astro Agent %s is running at %s" % (__version__, url), flush=True)
    print("Keep this window open while you use it. Press Ctrl+C to stop.", flush=True)
    updates.start_background()
    if not args.no_browser:
        threading.Timer(0.8, webbrowser.open, (url,)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
