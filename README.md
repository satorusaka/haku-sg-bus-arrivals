# Haku · Singapore bus arrivals

A Haku extension (widget package format 2, Server v1 extensions) that shows a bus stop's upcoming services like a station departures board, using LTA DataMall's Bus Arrival API.

**Status:** planning. No code yet. See [docs/PLAN.md](docs/PLAN.md) and the design directions in [mocks/](mocks/directions.png).

## Your LTA key

Every installation uses its own LTA DataMall AccountKey. Request one at [LTA DataMall](https://datamall.lta.gov.sg/content/datamall/en/request-for-api.html). Never commit a key to this repository: keys go only in the adapter's secret (see the plan).

## Planned layout

Mirrors Haku's [`examples/extension-contributions`](https://github.com/satorusaka/Haku/tree/main/examples/extension-contributions):

| Path | What |
| --- | --- |
| `src/index.ts` | `defineCapability` for the arrivals report and `defineWidget` layouts, written with `@haku/sdk` |
| `release/` | Built files Haku installs: `haku-extension.json`, capability and widget JSON. Generated, not hand-edited |
| `build-release.mjs` | Builds `release/` from `src/` and updates digests |
| `adapter/` | External adapter (Haku adapter protocol) that calls LTA and serves one resource per nearby stop, with a Dockerfile |
| `test/` | Release-matches-source check, adapter tests against recorded, key-free fixtures |

Data: contains information from LTA DataMall, made available under the [Singapore Open Data Licence](https://data.gov.sg/open-data-licence).
