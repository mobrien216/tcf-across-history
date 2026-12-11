# Across History

A scroll-driven map of the Cleveland Foundation's work, 1914 to 2026. It opens high over Northeast Ohio and flies down to the first place (1914). As visitors scroll, one story at a time glides up in the panel on the right (with its photos from the centennial site), a dotted path travels to the next place and a new dot pops onto the map. Recent paths are strongest and older ones fade. At the end, all 277 moments are on the map and each dot is clickable. The panel can be collapsed; its Join the Community and Give Now buttons always stay on screen.

Built as its own landing page, ready to sit behind a custom domain or become the "See Across History" feature on the Giving Platform. Styling follows Component Library 3.2 (tokens, type, buttons, chips, panels).

## What's in it

| Piece | Where |
|---|---|
| Page and copy | `index.html` |
| Styles | `css/site.css` |
| Story, scroll and animation logic | `js/main.js` |
| Map engines (Google Maps, keyless fallback) | `js/engine.js` |
| The 300 entries with coordinates | `js/entries.js` (generated) |
| Source spreadsheet, geocodes, image list | `data/` |
| Photos from the centennial timeline site (169 entries) | `assets/img/` |

## Colors: areas of impact

The spreadsheet tags each entry with one of 17 fields of interest. The map groups them under the Impact Agenda pillar colors:

| Color | Area | Fields of interest |
|---|---|---|
| Blue | Grow Our Region | Arts & Culture, Environment, Science, Agriculture, International Relations, Public Affairs, Information & Communications |
| Pink | Vibrant Neighborhoods | Community & Economic Development, Public Safety, Sports & Recreation |
| Orange | Connect People to Prosperity | Education, Social Sciences, International Human Rights (civil rights and equity) |
| Red | Well-being | Health, Human Services, Religion |
| Mid-green | Philanthropy and the Foundation | Philanthropy (gifts, leaders, annual reports, milestones) |

Change the grouping in `THEME` in `tools/build.py` and the names, colors and call-to-action lines in `THEMES` in `js/main.js`.

## Where the dots go

- Street addresses were geocoded with OpenStreetMap (Nominatim). Results are saved in `data/geocodes.json`.
- Entries marked "citywide", "countywide", "Northeast Ohio" or "location not confirmed" sit at a representative point and show an **Approximate** tag on their card.
- Leadership, report and milestone entries sit at the foundation's office of the era, as in the spreadsheet. Entries that share an address bloom outward in a small sunflower pattern so each dot stays visible.

To rebuild `js/entries.js` after editing the spreadsheet: export it to `data/sheet.json` with `python tools/xl.py "data/TCF Centennial Timeline Entries.xlsx" data/sheet.json`, then run `python tools/build.py js/entries.js` from the repository folder. New addresses need a line in `data/geocodes.json`.

## Turning on Google Maps

Without a key, the page runs on Esri's keyless light gray basemap and satellite imagery, which is fine for previews. The story opens on a wide satellite view of Northeast Ohio and zooms in to the first dot as you scroll; with Google, the satellite view switches to the styled map partway down. For a public launch, use Google:

1. In the foundation's Google Cloud project, enable the **Map Tiles API** (Photorealistic 3D Tiles, used by the 3D flight) and the **Maps JavaScript API** (the flat map used with reduced motion, `?2d`, or browsers without WebGL).
2. Create a browser key restricted to those two APIs and to the site's addresses (`http://localhost:5174/*` for testing, plus the custom domain). A separate key from the Cleveland Comes Together key keeps costs easy to track. Set a daily quota cap with IT.
3. For local testing, copy `js/config.local.example.js` to `js/config.local.js` and paste the key. That file is git-ignored.
4. For the published site, add the key as the repository secret `GOOGLE_MAPS_KEY`. The publish workflow writes it into the published copy only.
5. Optional: create a map style in Google Cloud Console and put its Map ID in `js/config.js` (`mapId`) for a vector map with smooth zooming.

Check Google's current Maps JavaScript API pricing and terms with whoever owns vendor terms. Each page view is one map load. With the 3D flight, each visit starts one 3D Tiles session; cap "root tile requests per day" on the Map Tiles API to hold the monthly cost. Google's credits must stay visible on screen while its 3D tiles show (the page does this).

## Run it locally

```powershell
node serve.mjs
```

Then open http://localhost:5174. There is no build step. Leaflet (fallback only) loads from unpkg at a pinned version.

## Publish on GitHub Pages

`.github/workflows/pages.yml` publishes the site whenever `main` changes. In the repository's Settings > Pages, set the source to **GitHub Actions**, then add the custom domain there and at the DNS provider. The page carries a `noindex` tag until Communications approves a public launch.

## 3D flight

When a browser supports WebGL, the page flies a 3D camera over the city (`js/engine3d.js`, three.js and 3d-tiles-renderer from a CDN).
Without a key it uses public USGS imagery on real terrain; with a key it adds Google Photorealistic 3D Tiles. Visitors who
prefer reduced motion, browsers without WebGL, or anyone adding `?2d` to the address get the flat map instead.
