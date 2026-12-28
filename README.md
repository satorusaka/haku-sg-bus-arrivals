# Haku · Singapore buses and trains

A Haku extension that shows a bus stop's next buses like a station departures board, from LTA DataMall's Bus Arrival API, and how the MRT and LRT are running, from its Train Service Alerts. You add the stops you want on the integration's Settings tab, by name or code, or nearest first from a location you choose.

![Direction D, Platform focus](mocks/widget-preview-v3.png)

Three bus widgets, all for one stop:

- **Bus arrivals**, the board (4×2, 4×4, 6×3): the next bus large, the rest listed under it.
- **Bus departures** (2×2, 4×2, 4×4, 6×3): no hero, every service one per line in service-number order, favourites pinned to the top.
- **Favourite buses** (2×1, 2×2, 4×2): only the services you star, each as a small next bus.

Each widget has a **Favourites** setting per tile: drag services from the stop's **Other services** into **Favourites**, up to 12, in the order you want them. A new tile has none. Favourites carry a gold star everywhere.

On the board, the next bus leads under a **Next bus** label. On Bus departures and Favourite buses, rows that run past the tile loop upward like the marquee (pinned favourites stay put); under reduced motion, and on the board, lists fit what they can and say "N more services". Each row has the service, where it goes (a loop arrow before a loop service's turning point; a name too long for its space loops like iOS's marquee), how crowded the bus is as three segments in LTA's colours (one green for seats, two amber for standing, three red for limited standing), minutes to the next bus (rounded down; under a minute reads **Arr**), and the bus after as a bare number (with "min" under the hero). Times from the timetable rather than GPS are faded. Services with no time stay at the bottom, dimmed, with an icon: an hourglass while the service runs with no estimate, a no-entry sign outside its hours. The last bus of the night carries a moon icon.

Full pages can show the next bus at a stop, the state of all train lines, and one train line. **Only these buses** limits the next bus to the services you type, such as `858, 85`.

## Trains

![The three train widgets in the dark theme](mocks/trains/widgets-dark.png)

Three train widgets. They need no setup beyond the LTA key:

- **Train lines** (2×2, 2×4, 3×3, 4×2, 4×4): all nine MRT and LRT lines, each normal, delayed or disrupted.
- **Train status** (2×1, 2×2, 4×2, 4×4): quiet while every line runs normally. In trouble, the worst line leads with the delay, the stretch, LTA's message, and free buses and shuttles.
- **Train line map** (2×2, 4×2, 4×4, 4×6): one line you pick, drawn in its own shape, with the Changi branch, the Circle Line as LTA draws it and the LRT loops. The affected stretch turns LTA's warning yellow and the rest of the line dims. At 4×6 every line is a list of up to 14 stations.

LTA sends alerts only when something is wrong, so "Normal" means LTA has no alert for the line. Minor delays come as a sentence, which the module reads for the line, the minutes and the stations; when it can't find a stretch, the widgets show LTA's sentence as it is. A message that names no line reads **Notice**. Messages older than a day are left out.

Stations are part of the extension (`runtime/lines.ts`), so a new station needs a release. The list includes the four that open on 26 December 2026: Xilin and Sungei Bedok on the Downtown Line, and Bedok South and Sungei Bedok on the Thomson–East Coast Line.

2.6.0 and later have their own icon and need a Haku version newer than 0.1.0. On Haku 0.1.0, use 2.5.0; earlier versions can’t be installed on it. The extension ships a runtime module, so Haku runs it in its own sandbox and you don't need to run anything else.

## Your LTA key

Every household uses its own LTA DataMall account key. Request one at [LTA DataMall](https://datamall.lta.gov.sg/content/datamall/en/request-for-api.html). You type it in Studio when you add the integration; Haku stores it encrypted. The module only ever holds a placeholder that Haku swaps for the key on requests to `datamall2.mytransport.sg`, so it can't send the key anywhere else, log it or save it. Never commit a key to this repository.

## Set it up

1. **Install the extension** in Studio from `satorusaka/haku-sg-bus-arrivals`, version `2.8.1`. Studio shows what its code may do and asks you to **Install and allow**:
   - connects only to `datamall2.mytransport.sg`, which is also the only place your key goes;
   - uses a location you choose, if any, to sort bus stops by distance (you can switch it to approximate on the connection's page);
   - keeps up to 2 MB: the stop list and the timetable for your stops.
2. **Add the integration** in Studio › Integrations › Add integration › Singapore buses and trains, and enter your LTA account key. It starts with no stops.
3. **Add bus stops** on the integration's **Settings** tab. Without a location, search by name or by the five-digit code on the stop's pole. Set **Location** (your household's, or latitude and longitude, or this device's) and the search lists the nearest stops first, with how far each is. Up to 30 stops, in the order you choose. Saving adds them without a reconnect.
4. **Add a Bus arrivals, Bus departures or Favourite buses widget** to a display and pick a stop. The train widgets are ready at once: pick **All MRT and LRT lines**, or a line for the map.

The module reads each stop's arrivals every 30 seconds: 10 stops is 10 calls, about 29,000 a day, and the trains add one call for all lines, well under LTA's 10 million. Bus stops load when the connection starts and are kept for a day. Routes and services load in the background, eight pages every 30 seconds, so for the first few minutes a service LTA has no time for shows the no-estimate hourglass even outside its hours.

## Develop

Needs Node 24. `npm install` brings [haku-sdk](https://github.com/satorusaka/Haku/blob/main/docs/sdk/getting-started.md), which has everything else.

| Command | What |
| --- | --- |
| `npm run preview` | The widgets with their own sample data, at http://127.0.0.1:5181, following your edits |
| `npm run dev -- --settings settings.json --household 1.30,103.83,Asia/Singapore` | The module in Haku's sandbox against LTA DataMall, with your own key in `settings.json`. Git ignores that file |
| `npm run build` | Rebuilds `release/` and `haku-extension.json` |
| `npm test` | The board logic, and the module in Haku's sandbox against made-up, key-free LTA data at full size |
| `npm run verify` | Checks the release matches the source, Haku accepts it and every widget fits. Needs Chrome or Chromium |

| Path | What |
| --- | --- |
| `haku.config.ts` | The extension: its version, widgets, settings and what the module may reach |
| `src/capability.ts` | The capability `satorusaka.sgbus.arrivals.v1`: the stop, the soonest service (`first`), the rest (`later`) and all of them (`services`). `satorusaka.sgbus.trains.v1`: every line's status and the worst alert. `satorusaka.sgbus.train-line.v1`: one line and its affected stretch |
| `src/index.ts`, `src/departures.ts`, `src/favourites.ts` | The three bus widgets' layouts; `src/parts.ts` holds what they share and the preview data |
| `src/line-board.ts`, `src/train-status.ts`, `src/line-map.ts` | The three train widgets' layouts; `src/train-parts.ts` holds what they share, `src/line-shapes.ts` draws the lines |
| `runtime/module.mjs` | The runtime module Haku runs in its sandbox; bundled into `release/runtime.js` |
| `runtime/board.mjs` | LTA data to a stop's board |
| `runtime/lines.ts`, `runtime/trains.ts` | The lines and their stations; LTA's train alerts to reports |
| `src/complications.ts` | The small readings for full pages |
| `release/`, `haku-extension.json` | What Haku installs. Generated: run `npm run build` |
| `test/` | Tests and fixtures |
| `docs/PLAN.md`, `mocks/` | The plan and the design directions |

Data: contains information from LTA DataMall, made available under the [Singapore Open Data Licence](https://data.gov.sg/open-data-licence).

The code is under the [MIT license](LICENSE). The data stays under LTA's terms.

## Release

Bump `version` in `haku.config.ts` (and a widget's own version if it changed), run `npm run build`, `npm test` and `npm run verify`, commit, then publish a GitHub Release whose tag is `v<version>`. Haku lists versions from published GitHub Releases, so a bare tag isn't enough.
