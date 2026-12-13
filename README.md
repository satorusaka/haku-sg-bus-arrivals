# Haku · Singapore bus arrivals

A Haku extension that shows a bus stop's next buses like a station departures board, from LTA DataMall's Bus Arrival API. You pick the stop in Studio from the 20 stops nearest your household, nearest first.

![Direction D, Platform focus](mocks/widget-preview.png)

Sizes: 2×1, 2×2, 4×2, 4×4 and 6×3. Each row has the service, where it goes ("Loop · Yishun Ave 6" for a loop service), minutes to the next bus (rounded down; under a minute reads **Arr**) with a load dot in LTA's colours, and the bus after. Times from the timetable rather than GPS are faded. Services with no time stay at the bottom, dimmed: **No est. available** while the service runs, **Not in operation** outside its hours.

Needs Haku with adapter settings and the household location in the adapter hello ([PR 292](https://github.com/satorusaka/Haku/pull/292), merged 14 Dec 2026).

## Your LTA key

Every household uses its own LTA DataMall account key. Request one at [LTA DataMall](https://datamall.lta.gov.sg/content/datamall/en/request-for-api.html). You type it in Studio when you add the adapter; Haku stores it encrypted and passes it to the adapter when it connects. The adapter never logs or saves it. Never commit a key to this repository.

## Set it up

1. **Run the adapter** next to Haku. With Haku's Compose setup, see [compose.sgbus.yaml](compose.sgbus.yaml): clone this repository beside Haku's checkout, make a token, add the file to `COMPOSE_FILE`, set `HAKU_V1_PRIVATE_ADAPTER_HOSTS=sgbus`, and `docker compose up -d --build`.
2. **Set the household location** in Studio › Settings, if you haven't.
3. **Install the extension** in Studio from `satorusaka/haku-sg-bus-arrivals`, version `1.0.0`.
4. **Add the adapter** in Studio › Integrations: external adapter, `ws://sgbus:8080/adapter`, the token from step 1, link it to Singapore bus arrivals, and enter your LTA account key.
5. **Add a Bus arrivals widget** to a display and pick a stop.

### Adapter settings

| Variable | Default | What |
| --- | --- | --- |
| `HAKU_ADAPTER_TOKEN` or `HAKU_ADAPTER_TOKEN_FILE` | required | The bearer token Haku presents |
| `PORT` | 8080 | Where the adapter listens (`/adapter`, `/health`) |
| `SGBUS_NEARBY` | 20 | How many stops to list, 1 to 50 |
| `SGBUS_POLL_SECONDS` | 30 | How often to read arrivals, at least 20 (LTA updates every 20 s) |
| `SGBUS_LATITUDE`, `SGBUS_LONGITUDE` | none | A location to use if Haku sends none |
| `SGBUS_CACHE_DIR` | `/data` in Docker | Where bus stops, routes and services are kept for a day |

The adapter reads every listed stop each poll: 20 stops every 30 seconds is about 58,000 calls a day, well under LTA's 10 million. Bus stops, routes and services load once a day.

## Develop

Haku doesn't publish its SDK to npm, so this repository uses a Haku checkout (`HAKU_DIR`, default `../Haku`) and Node 24.

| Command | What |
| --- | --- |
| `npm install` | Installs `ws` |
| `npm run preview` | The SDK's widget preview with sample data, at http://127.0.0.1:5180 |
| `npm run build` | Rebuilds `release/` and `haku-extension.json` from `src/index.ts` |
| `npm test` | Checks the release matches the source and Haku accepts it, the board logic, and the adapter protocol against made-up, key-free LTA data |

| Path | What |
| --- | --- |
| `src/index.ts` | The capability (`satorusaka.sgbus.arrivals.v1`) and the widget's layouts |
| `release/`, `haku-extension.json` | What Haku installs. Generated: run `npm run build` |
| `adapter/` | The adapter: `server.mjs` (protocol), `board.mjs` (LTA data to reports), `lta.mjs` (DataMall client), `Dockerfile` |
| `test/` | Tests and fixtures |
| `docs/PLAN.md`, `mocks/` | The plan and the design directions |

Data: contains information from LTA DataMall, made available under the [Singapore Open Data Licence](https://data.gov.sg/open-data-licence).

## Release

Bump `version` in `build-release.mjs` (and the widget's `release` in `src/index.ts` if it changed), run `npm run build` and `npm test`, commit, then publish a GitHub Release whose tag is `v<version>`. Haku lists versions from published GitHub Releases, so a bare tag isn't enough.
