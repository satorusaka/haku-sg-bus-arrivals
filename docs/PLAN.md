# Plan · Singapore bus arrivals for Haku

Status: built, 14 Dec 2026. Haku's side merged as [PR 292](https://github.com/satorusaka/Haku/pull/292) (adapter settings with a secret LTA key field, the household location in the adapter hello, picker order, minutes rounding). The extension follows this plan; see the README to set it up. The separate adapter container it describes was replaced by the runtime module in 1.1.0 and removed in December 2026, when Haku dropped external adapters. Sections below are the original plan.

## Decisions (14 Dec 2026)

- **Design:** direction D, Platform focus ([mock](../mocks/d-platform-focus.png)). Minutes, not clock times. No Japanese labels. No footer strip on larger sizes: they show more services instead. No wheelchair info (every SG bus is accessible). Services with no times stay on the board, dimmed at the bottom ("Not in operation" / "No est. available"). Timetable-based times (Monitored 0) are faded. Load uses LTA's green/amber/red.
- **Repo:** public.
- **Stop picker:** Studio's resource picker, ordered by distance from the household (nearest first).
- **Key:** a key field in Studio, like Home Assistant's: an extension-declared secret adapter setting (Haku PR 292).

## Goal

A widget that shows one bus stop's services, sorted by the next arrival, with the next bus and the one after, styled like a station departures board. The Owner picks the stop from the ~20 stops closest to the household location. Each installation uses its own LTA DataMall AccountKey.

## How it fits Haku today (v2 widgets, Server v1 extensions)

Haku's extension model (see `docs/sdk/extensions.md` and `examples/extension-contributions` in the Haku repo) has three parts, and this extension uses all three:

1. **A capability** the extension defines, `satorusaka.sgbus.arrivals.v1` (package ID `satorusaka.sgbus`, to confirm). It is the shape of one stop's report.
2. **A widget package** (format 2) built with `@haku/sdk`, with one layout per footprint.
3. **An external adapter** that speaks the Haku adapter protocol (`haku.adapter.v1`). Haku dials it over WebSocket. Only an adapter linked to this extension can feed its widget.

Haku installs the extension from a tagged release of a **public** GitHub repo (`v<version>` tag, `haku-extension.json` at the root, SHA-256 digests). The adapter runs as its own Docker service next to Haku (cleartext `ws://` only to a service name in `HAKU_V1_PRIVATE_ADAPTER_HOSTS`).

### Picking the stop

Each nearby stop is one **resource** in the adapter's catalog (key = the 5-digit stop code, label like "Opp Yishun Stn · 59073", grouped by road). In Studio the Owner binds the widget to a stop with the normal resource picker, so "the list of bus stops" is the picker. This needs no new Haku feature and keeps one widget = one stop. The adapter only lists the N nearest stops (default 20, configurable up to ~50); the catalog limit is 2,000 per integration, so the whole island (~5,200 stops) would not fit anyway.

Alternative (not recommended): one "nearby stops" resource and a `choice` setting `fromInput`. The report can't depend on the chosen stop, so the adapter would have to send arrivals for all 20 stops in one report.

### Household location

The household location (`latitude`, `longitude`, set in Studio's Settings page, ADR-027) is **not available to adapters** in the v1 adapter protocol: `hello` carries only `integrationId` and protocol majors. Options:

- **A. Small Haku change (recommended):** add an optional `household { latitude, longitude, timeZone }` to `hello` for connections linked to an extension that asks for it in its manifest (`"needs": ["household.location"]`), and resend on change. Owner sees "Shares the household location" on install. The adapter re-sorts its catalog when it changes.
- **B. No Haku change:** set `SGBUS_LATITUDE` / `SGBUS_LONGITUDE` (or a postal code) on the adapter. Works today, but duplicates the household setting.

The adapter can ship B first and switch to A when Haku supports it.

### The LTA AccountKey

Haku's docs say external adapter secrets live with the adapter operator. So:

- **Today:** the key is a Docker secret (`/run/secrets/lta_account_key`) or `LTA_ACCOUNT_KEY` env var on the adapter. Haku never sees it. The README asks each user to request their own key. Nothing in this repo, its fixtures, tests or mocks contains a real key; CI will fail a build that finds a 24-char base64 string ending `==` in tracked files.
- **If you want Studio to ask for the key:** Haku would need extension-declared connection fields (encrypted like HA tokens) passed to the adapter at connect time. That's a bigger Haku feature; I'd defer it.

## LTA DataMall facts

Checked against the LTA DataMall API User Guide v6.11 (30 Oct 2026) and the API Terms of Service.

| | |
| --- | --- |
| Arrivals | `GET https://datamall2.mytransport.sg/ltaodataservice/v3/BusArrival?BusStopCode=NNNNN` (optional `ServiceNo`), header `AccountKey`, `accept: application/json`. Updated every 20 seconds |
| Per service | `ServiceNo`, `Operator` (SBST, SMRT, TTS, GAS), `NextBus`, `NextBus2`, `NextBus3` |
| Per bus | `EstimatedArrival` (ISO time, +08:00; empty when none), `Monitored` (1 = from bus GPS, 0 = schedule), `Load` (SEA seats, SDA standing, LSD limited standing), `Type` (SD single, DD double, BD bendy), `Feature` (WAB wheelchair), `OriginCode`, `DestinationCode`, `VisitNumber`, `Latitude`/`Longitude` |
| Stops | `GET .../ltaodataservice/BusStops?$skip=N`, 500 records a call (~11 calls for ~5,200 stops). `BusStopCode`, `RoadName`, `Description`, `Latitude`, `Longitude`. Updated ad hoc |
| Limits | ToS: up to 10 million calls a day per key; exceeding may suspend the key. Keep credentials confidential |
| Licence | Singapore Open Data Licence: attribute "Contains information from LTA DataMall" (README and the widget's About) |
| Gotchas (guide) | When a service has no data, nothing is returned for it, not even empty tags. NextBus2/3 are blank strings near the last bus. Latitude/Longitude are "0.0" for scheduled (Monitored 0) buses. Loop services have OriginCode = DestinationCode; 225G/225W style services run both directions and must be listed separately. |
| Gotchas | Services not running are absent or have empty `NextBus`. Destination comes as a stop code, so names come from the BusStops list. ETA system outages happen (Jan 2026), so an empty list must read as "No arrival info", not "No buses" |

### Adapter behaviour

- **Stops cache:** download all BusStops at start and daily (~11 calls), keep on disk. Distance with haversine from the household point; catalog = nearest N, re-sorted when the location changes. Destination names from the same cache (`DestinationCode` → `Description`, shortened: "Interchange" → "Int").
- **Polling:** each listed stop every 30 s (data refreshes every 20 s) (20 stops ≈ 58k calls a day, 0.6% of the limit). Back off to 60 s if Haku has no published widget bound to it, if the protocol lets the adapter know; otherwise poll all. Stagger calls; jittered backoff on 429/5xx; report stale, not empty, on failure.
- **Report (`satorusaka.sgbus.arrivals.v1`):** `stop { code, name, road }`, `services[]` (≤ 40) sorted by first arrival, each `{ no, operator, destination, buses[] (≤ 3) { at, monitored, load, type, wheelchair } }`, `fetchedAt`. Times are absolute; the display counts down with its own clock (`format: minutes`), so minutes stay right between 30 s reports. 0 shows as "Arr".
- **Actions:** `refresh` (optional, a tap on the header).

## Guide advisements we follow

- **Rounding:** minutes round **down**; under 1 minute shows "Arr" (3:49 → 3 min, 0:59 → Arr). Haku's `format: minutes` rounds **up** today, so either add a `round: 'down'` option to it in the Haku PR (preferred), or the adapter sends `countdownAt = EstimatedArrival − 60 s`.
- **No data:** a service with no arrival data shows "No est. available" if it should be running, "Not in operation" if outside its hours. Hours come from the Bus Routes API (first/last bus per stop, weekday/Saturday/Sunday), which the adapter downloads daily with the stops (~52 calls). Arrival data always wins over the schedule.
- **Load colours:** green seats available, amber standing, red limited standing. Used on D's load bars.
- **Schedule indicator:** a mark when Monitored is 0 (time from the timetable, not GPS).
- **Loops:** destination reads "Loop" plus the loop point from the Bus Services API's `LoopDesc` (e.g. "Loop · Raffles Blvd").

## Widget

Settings (all optional): show following bus (on), times as minutes or clock times, max rows (auto), hide services (list from input, for routes you never take), Japanese column heads (off). Footprints: 2×1, 2×2, 4×2, 4×4, 6×3 (and `full` later). Rows fit honestly: "+3 more" when services don't fit.

Five directions are mocked in `mocks/directions.png` (source `mocks/directions.html`):

| | Direction | Feasible in v2 now? |
| --- | --- | --- |
| A | Concourse LED: amber on black, mono type, JP column heads | Needs a mono/tabular text option in the SDK, else Inter |
| B | JR LCD board: navy, operator-coloured service badges, clock times, 到着 | Mostly; badges need palette backgrounds on text, which exist |
| C | Split-flap tiles | Needs a new per-character node and animation |
| D | Platform focus: next bus as hero, list below, ticker | Yes |
| E | Haku native: Haku tile language, light/dark, Solid/Glass | Yes |

Recommendation: **B or D**, built with Haku tokens so they work in light and dark. A is the strongest "station" look and becomes possible if we add one SDK text option (`font: 'mono'` with tabular numerals) to Haku, which v3's curated fonts plan covers anyway.

## Build steps (after the questions are answered)

1. Scaffold from `examples/extension-contributions`: `src/index.ts`, `build-release.mjs`, `release/`, tests. `@haku/sdk` pinned to a Haku commit.
2. Capability + widget layouts for the chosen direction, checked with `haku-widget check` and `preview` (Solid/Glass, light/dark, Tinted, Low power, 200% zoom).
3. Adapter: stops cache, nearest-N catalog, polling, report mapping, recorded LTA fixtures (no key), Dockerfile, compose snippet.
4. (If A is chosen) Haku PR: household location in adapter `hello`.
5. Try on Jimmy's instance: install from the repo tag, add the adapter, bind a stop, publish.
6. Release `v1.0.0`.

## v3 note

Haku's widget SDK v3 is a planned clean break (no v2 readers). This extension targets v2 because that's what runs today; the layouts will need porting at the v3 cutover. The adapter and capability carry over.

## Open questions for Jimmy

1. **Location:** add household location to the adapter protocol in Haku (A), or set coordinates on the adapter (B) for now?
2. **Key:** OK for the key to be an adapter Docker secret (works today), rather than a field in Studio?
3. **Stop picker:** OK for the nearby stops to show in Studio's normal resource picker?
4. **Repo visibility:** Haku installs extensions only from public repos. Keep this private while building and make it public at v1.0.0?
5. **Design:** which direction(s)? Minutes ("4 min") or clock times ("14:27") as default? Japanese labels on or off?

## Haku changes this needs (proposed, one PR in satorusaka/Haku)

All three are adapter-protocol and Studio changes, not widget-format changes, so the v3 widget SDK work is not affected; v3 keeps the adapter protocol.

1. **Household location to linked adapters:** optional `household { latitude, longitude, timeZone }` in `hello` (and a frame when it changes), only for a connection linked to an extension whose manifest asks for `household.location`.
2. **Extension connection fields:** the manifest declares fields such as `{ key: "accountKey", label: "LTA account key", secret: true }`. Studio's external adapter form shows them, Haku encrypts secrets like the Home Assistant token, and sends them to the adapter in `hello` (only over the private Docker link or TLS). The adapter keeps nothing on disk.
3. **Catalog order:** the adapter may send an `order` number per resource; Studio's resource picker keeps that order for the integration instead of sorting by label. Labels show distance: "Opp Yishun Stn · 59073 · 120 m".
