# TraderNote landing page

A static product page for TraderNote. Serve it over HTTP rather than opening it as a file:

```bash
cd landing
python -m http.server 5174 --bind 127.0.0.1
```

Then open <http://127.0.0.1:5174/>.

The page follows the `design-taste-frontend` 2.5.1 build rules. Its finish state is `GATE: PASS`; the two hero stress-test waivers are in `.taste-skill/waivers.json`.

- Main action: `下载 Windows 版` links to GitHub Releases.
- Fonts: IBM Plex Sans and IBM Plex Mono, with system CJK fallbacks.
- The product window, plan tree and textbook are live HTML, not screenshots.
- All page links point to the live site or to a section on the page.
