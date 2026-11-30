# ✦ Astro Agent

A KP (Krishnamurti Paddhati) astrology agent that runs on your own computer. It casts the chart
with NASA JPL accuracy, judges every matter with the **Prediction ToolKit** rule book, finds the
Dasa periods, and writes a detailed, printable life report. An AI of your choice (Sarvam, DeepSeek,
ChatGPT, Claude, Gemini or any OpenAI-compatible service) can read uploaded documents and word
the commentary, but **the AI never decides a prediction**: every verdict comes from the rules.

## Phone and laptop app (no installation needed)

Open **https://pvramkumar75.github.io/astro-agent/** on any phone or computer.

- **Android (Chrome)** and **laptops (Chrome / Edge)**: tap **⤓ Install app** at the top (or the browser's
  "Install" / "Add to Home screen" menu item). It then opens from its own icon like any app.
- **iPhone / iPad (Safari)**: tap **Share**, then **Add to Home Screen**.

The whole engine runs inside the app, so it works offline once opened (only AI requests need the
internet). On first start, type the passphrase you were given in **Settings → Rule book**, and if you
want AI-written reports, your own API key in **Settings → AI provider**. New versions arrive by
themselves: the app shows **Update now** when one is ready.

Publishing a new app version (for the maintainer): raise `__version__` in `astroagent/__init__.py`,
commit and push, then run `python tools/publish_app.py`.

## Desktop version (one-line install)

**Windows** – open PowerShell and paste:

```powershell
irm https://raw.githubusercontent.com/pvramkumar75/astro-agent/main/install.ps1 | iex
```

**macOS / Linux** – open Terminal and paste:

```sh
curl -fsSL https://raw.githubusercontent.com/pvramkumar75/astro-agent/main/install.sh | sh
```

If Python 3.10+ is missing, the installer downloads the latest Python from python.org (checking
its digital signature), installs it for your user, sets up a private environment and opens the
agent in your browser. Afterwards, start it from the **Astro Agent** desktop icon or by typing
`astroagent` in a new terminal.

## Updates

When a new version is published, Astro Agent shows a gold bar at the top:
**⬆ Astro Agent x.y is available — Update now / Later**. *Update now* opens a window that downloads
the new release, checks its SHA-256 checksum, installs it and starts the agent again. The rule book,
settings, API key and reports are kept. You can also run `astroagent update`, or simply paste the
install line again. Turn the notice off or check by hand in **Settings → Updates**.

Publishing a new version (for the maintainer): raise `__version__` in `astroagent/__init__.py`,
commit and push, then run `python tools/publish_release.py`. The release ZIP is built from committed
files only, so the ToolKit and the rules built from it can never be included.

## First start

1. **Settings → Rule book:** choose the *Prediction ToolKit* `.xlsx` (ask the person who shared
   the agent with you). The rules are converted once and kept inside the agent.
2. **Settings → AI provider (optional):** pick a provider, paste your API key, choose a model and
   press **Test**. The key is stored only on your computer (encrypted with your Windows login).
3. **Birth details:** type the details, or drop a birth chart / horoscope / notes in any format
   (PDF, Word, Excel, PowerPoint, text, HTML, email, photo) and press *Use these details*.

## What it does

| Tab | Contents |
| --- | --- |
| Chart | South Indian KP chart, planets and cusps with sign/star/sub/sub-sub lords, ABCD significations, L1–L4 house activation, aspects, untenanted planets, pattern across cusps, Vimshottari Dasa–Bhukti–Antara–Sukshma |
| Predictions | Every Ready Reckoner and Job rule judged by the cusp sub lord → star lord chain (deposition decides, ownership enhances, conjunction/opposition interferes, retrograde gate, node agency, fruitful/barren signs), with the Prediction Algorithm checklist and the supportive Dasa windows |
| Cusps | All twelve cusps matched against the 1,500+ master rules |
| Ask | Plain-language questions mapped to the rules, judged and timed |
| Timing | Ruling planets with the retrograde rules, Time-of-Event (24 hours / 30 days / 1 year), birth-time check, quantum astrology |
| Report | A detailed report (nature, education, career, wealth, marriage, children, property, travel, health, timing, remedies, Fortuna, numerology) with optional AI commentary, then Open / Print / Download PDF |

## Classical systems, matching and camera readings

The home screen is a grid of icons. Beside the KP screens above it offers:

| Screen | Contents |
| --- | --- |
| Parashara Kundali | Rashi and divisional charts (D1–D60), dignity, combustion, aspects, houses, Sade Sati |
| Ashtaka Varga | Bhinna and Sarva Ashtakavarga |
| Yogas | Common classical yogas, each with the reason it is formed |
| Jaimini | Seven Chara Karakas, Karakamsha, Arudha Padas, Chara Dasha (K.N. Rao) |
| Bhrigu Nandi Nadi | Planet-to-planet sign relations and Jupiter progression |
| Nakshatra Nadi | The **general** star-lord principle only; not any particular teacher's unpublished rules |
| Marriage Matching | 36-point Ashtakoota, ten Poruthams, Kuja dosha, KP 7th-cusp promise |
| Palm and Face Reading | A camera photo read by your AI provider (needs a model that accepts images) |

These use the Lahiri ayanamsa and whole-sign houses, apart from the KP promise in matching and the
Dasa periods in Nakshatra Nadi. Point tables vary between traditions. Palm and face readings are
traditional readings for reflection; the photo goes only to the provider you chose, after you tick the
box, and is not stored.

## Privacy

Astro Agent listens only on `127.0.0.1`. Uploaded documents stay in memory and vanish when the
agent stops. Nothing is sent anywhere unless you tick an AI option, and then only to the provider
you chose. The toolkit and the rules built from it are never included in this repository.

## Accuracy

Planet positions come from NASA JPL's DE440 ephemeris (1900–2100) with the KP New ayanamsa and
Placidus houses; they agree with professional KP software to about one arc-second. Astrology offers
perspective, not certainty: the report is not medical, legal or financial advice.

## For developers

```sh
python -m astroagent --import-rules "Prediction ToolKit.xlsx"   # load rules from the command line
python tools/build_rulebook.py "Prediction ToolKit.xlsx"        # build rules into the package (git-ignored)
python tools/build_ephemeris.py de440s.bsp astroagent/data/de440_1900_2100.bin
```
