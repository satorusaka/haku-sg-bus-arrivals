# Haku · Singapore bus arrivals

A Haku extension that shows a bus stop's next buses like a station departures board, from LTA DataMall's Bus Arrival API. You add the stops you want on the integration's Settings tab, by name or code, or nearest first from a location you choose.

![Direction D, Platform focus, on widget SDK v3](mocks/widget-preview-v3.png)

Three widgets, all for one stop:

- **Bus arrivals**, the board (4×2, 4×4, 6×3): the next bus large, the rest listed under it.
- **Bus departures** (2×2, 4×2, 4×4, 6×3): no hero, every service one per line in service-number order, favourites pinned to the top.
- **Favourite buses** (2×1, 2×2, 4×2): only the services you star, each as a small next bus.

Each widget has a **Favourites** setting per tile: drag services from the stop's **Other services** into **Favourites**, up to 12, in the order you want them. A new tile has none. Favourites carry a gold star everywhere.

On the board, the next bus leads under a **Next bus** label. On Bus departures and Favourite buses, rows that run past the tile loop upward like the marquee (pinned favourites stay put); under reduced motion, and on the board, lists fit what they can and say "N more services". Each row has the service, where it goes (a loop arrow before a loop service's turning point; a name too long for its space loops like iOS's marquee), how crowded the bus is as three segments in LTA's colours (one green for seats, two amber for standing, three red for limited standing), minutes to the next bus (rounded down; under a minute reads **Arr**), and the bus after as a bare number (with "min" under the hero). Times from the timetable rather than GPS are faded. Services with no time stay at the bottom, dimmed, with an icon: an hourglass while the service runs with no estimate, a no-entry sign outside its hours. The last bus of the night carries a moon icon.

From 2.0.0 the widget is built with Haku's widget SDK v3 (format 3), so it needs a Haku server running widget format 3 (`HAKU_WIDGET_FORMAT=3`). A format 2 server stays on 1.1.0. The extension ships a runtime module, so Haku runs it in its own sandbox and you don't need to run anything else.

## Your LTA key

Every household uses its own LTA DataMall account key. Request one at [LTA DataMall](https://datamall.lta.gov.sg/content/datamall/en/request-for-api.html). You type it in Studio when you add the integration; Haku stores it encrypted. The module only ever holds a placeholder that Haku swaps for the key on requests to `datamall2.mytransport.sg`, so it can't send the key anywhere else, log it or save it. Never commit a key to this repository.

## Set it up

1. **Install the extension** in Studio from `satorusaka/haku-sg-bus-arrivals`, version `2.4.2`. Studio shows what its code may do and asks you to **Install and allow**:
   - connects only to `datamall2.mytransport.sg`, which is also the only place your key goes;
   - uses a location you choose, if any, to sort bus stops by distance (you can switch it to approximate on the connection's page);
   - keeps up to 2 MB: the stop list and the timetable for your stops.
2. **Add the integration** in Studio › Integrations › Add integration › Singapore bus arrivals, and enter your LTA account key. It starts with no stops.
3. **Add bus stops** on the integration's **Settings** tab. Without a location, search by name or by the five-digit code on the stop's pole. Set **Location** (your household's, or latitude and longitude, or this device's) and the search lists the nearest stops first, with how far each is. Up to 30 stops, in the order you choose. Saving adds them without a reconnect.
4. **Add a Bus arrivals, Bus departures or Favourite buses widget** to a display and pick a stop.

2.4.0's widgets resize freely within ranges (Bus arrivals from 4×2 up, the other two from 2×2), which needs a Haku server with range layouts (Haku PR 467). 2.3.0 needs a Haku server with the integration Settings tab (Haku PR 436). It replaces the 20 nearest stops and Extra bus stops of earlier versions: after updating, add your stops on the Settings tab.

The module reads each stop's arrivals every 30 seconds: 10 stops is 10 calls, about 29,000 a day, well under LTA's 10 million. Bus stops load when the connection starts and are kept for a day. Routes and services load in the background, eight pages every 30 seconds, so for the first few minutes a service LTA has no time for shows the no-estimate hourglass even outside its hours.

### Or run the adapter container

The adapter container still reports the same capability if you'd rather run it next to Haku. With Haku's Compose setup, see [compose.sgbus.yaml](compose.sgbus.yaml): clone this repository beside Haku's checkout, make a token, add the file to `COMPOSE_FILE`, set `HAKU_V1_PRIVATE_ADAPTER_HOSTS=sgbus`, and `docker compose up -d --build`. Then in Studio › Integrations add an external adapter at `ws://sgbus:8080/adapter` with the token, link it to Singapore bus arrivals, and enter your LTA account key. The container lists only the nearest stops: choosing stops on the Settings tab needs the runtime module.

| Variable | Default | What |
| --- | --- | --- |
| `HAKU_ADAPTER_TOKEN` or `HAKU_ADAPTER_TOKEN_FILE` | required | The bearer token Haku presents |
| `PORT` | 8080 | Where the adapter listens (`/adapter`, `/health`) |
| `SGBUS_NEARBY` | 20 | How many stops to list, 1 to 50 |
| `SGBUS_POLL_SECONDS` | 30 | How often to read arrivals, at least 20 (LTA updates every 20 s) |
| `SGBUS_LATITUDE`, `SGBUS_LONGITUDE` | none | A location to use if Haku sends none |
| `SGBUS_CACHE_DIR` | `/data` in Docker | Where bus stops, routes and services are kept for a day |

## Develop

Haku doesn't publish its SDK to npm, so this repository uses a Haku checkout (`HAKU_DIR`, default `../Haku`) and Node 24.

| Command | What |
| --- | --- |
| `npm install` | Installs `ws` and `esbuild` |
| `npm run preview [-- src/departures.ts]` | The v3 SDK's widget preview with the widget's own sample data, at http://127.0.0.1:5181 |
| `npm run build` | Rebuilds `release/` and `haku-extension.json` from `src/`, with Haku's v3 CLI, and `runtime/module.mjs` |
| `npm test` | Checks the release matches the source and Haku accepts it, the board logic, the adapter protocol, and the runtime module in Haku's own sandbox, against made-up, key-free LTA data at full size |

| Path | What |
| --- | --- |
| `src/capability.ts` | The capability `satorusaka.sgbus.arrivals.v1`: the stop, the soonest service (`first`), the rest (`later`) and all of them (`services`) |
| `src/index.ts`, `src/departures.ts`, `src/favourites.ts` | The three v3 widgets' layouts; `src/parts.ts` holds what they share and the preview data |
| `runtime/module.mjs` | The runtime module Haku runs in its sandbox; bundled into `release/runtime.js` |
| `release/`, `haku-extension.json` | What Haku installs. Generated: run `npm run build` |
| `adapter/` | The adapter: `server.mjs` (protocol), `board.mjs` (LTA data to reports), `lta.mjs` (DataMall client), `Dockerfile` |
| `test/` | Tests and fixtures |
| `docs/PLAN.md`, `mocks/` | The plan and the design directions |

Data: contains information from LTA DataMall, made available under the [Singapore Open Data Licence](https://data.gov.sg/open-data-licence).

## Release

Bump `version` in `build-release.mjs` (and the widget's `release` in `src/index.ts` if it changed), run `npm run build` and `npm test`, commit, then publish a GitHub Release whose tag is `v<version>`. Haku lists versions from published GitHub Releases, so a bare tag isn't enough.
