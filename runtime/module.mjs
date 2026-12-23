// The Singapore bus arrivals runtime module: LTA DataMall's boards, read by code Haku runs in its sandbox (ADR-041), so there is no
// container to run. The Owner adds bus stops on the integration's Settings tab: `options` answers the search there (by
// name or code, nearest first when a location is set), and `catalog` lists the stops they added, in their order. Haku
// calls `refresh` every 30 seconds with those stops. Built into release/runtime.js by `haku build`.
//
// Budgets: catalog has 2 s of CPU and refresh and options 250 ms, each with 15 s of wall time and at most 4 requests in
// flight. Bus stops (about 11 pages of 500) load in catalog and are kept for a day. Routes (about 55 pages) are too many
// for one call, so they load eight pages per refresh, keeping only rows for the listed stops, and are saved as they go
// so a restart resumes.
//
// Trains (2.7.0): the nine MRT and LRT lines, one resource each and one for all of them, are always listed after the
// stops. LTA answers for every line in one call, so a refresh asks once however many of them are on displays.
import { boardReport, distance, stopLabel } from './board.mjs'
import { lines } from './lines.ts'
import { lineReport, readAlerts, trainsReport } from './trains.ts'

export const capability = 'satorusaka.sgbus.arrivals.v1'
const trainsCapability = 'satorusaka.sgbus.trains.v1'
const lineCapability = 'satorusaka.sgbus.train-line.v1'
const trainsKey = 'trains'
const linePrefix = 'train-line.'
const isTrain = key => key === trainsKey || key.startsWith(linePrefix)
const trainResources = [
  { key: trainsKey, label: 'All MRT and LRT lines', icon: 'train', capabilities: [trainsCapability] },
  ...lines.map(line => ({ key: linePrefix + line.code, label: line.name.endsWith('LRT') ? line.name : `${line.name} Line`, icon: line.name.endsWith('LRT') ? 'tram' : 'subway', capabilities: [lineCapability] })),
]
const base = 'https://datamall2.mytransport.sg/ltaodataservice'
const day = 24 * 60 * 60 * 1000
const pageSize = 500
/** Search results Haku shows. */
const maxOptions = 50
/** Requests at once: Haku refuses a fifth. */
const parallel = 4
/** Timetable pages fetched per refresh, after the arrivals. */
const pagesPerRefresh = 8

class LtaError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
  get rejectedKey() { return this.status === 401 || this.status === 403 }
}

async function get(ctx, path) {
  const response = await ctx.fetch(`${base}/${path}`, { headers: { AccountKey: ctx.secret('accountKey'), accept: 'application/json' } })
  if (!response.ok) throw new LtaError(`LTA DataMall answered ${response.status}`, response.status)
  try { return await response.json() }
  catch { throw new LtaError('LTA DataMall sent something that is not JSON', response.status) }
}

const rows = body => Array.isArray(body?.value) ? body.value : []

/** Runs `task` over `items`, at most `parallel` at once, in order. */
async function pool(items, task) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(parallel, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      out[index] = await task(items[index], index)
    }
  }))
  return out
}

/** Every bus stop, a round of pages at a time until a short page. */
async function allStops(ctx) {
  const out = []
  for (let page = 0; page < 40; page += parallel) {
    const pages = await pool(Array.from({ length: parallel }, (_, offset) => page + offset), index => get(ctx, `BusStops?$skip=${index * pageSize}`).then(rows))
    for (const list of pages) for (const stop of list) {
      out.push({ BusStopCode: stop.BusStopCode, RoadName: stop.RoadName, Description: stop.Description, Latitude: stop.Latitude, Longitude: stop.Longitude })
    }
    if (pages.some(list => list.length < pageSize)) return out
  }
  return out
}

const compactRoute = row => ({
  ServiceNo: row.ServiceNo, Direction: row.Direction, BusStopCode: row.BusStopCode,
  WD_FirstBus: row.WD_FirstBus, WD_LastBus: row.WD_LastBus, SAT_FirstBus: row.SAT_FirstBus, SAT_LastBus: row.SAT_LastBus,
  SUN_FirstBus: row.SUN_FirstBus, SUN_LastBus: row.SUN_LastBus,
})
const compactService = row => ({
  ServiceNo: row.ServiceNo, Direction: row.Direction, OriginCode: row.OriginCode, DestinationCode: row.DestinationCode, LoopDesc: row.LoopDesc,
})

// What the module holds between calls. Haku keeps one sandbox for the connection, so this lives until it restarts;
// ctx.store keeps the same things across restarts.
let index = null       // { at, all: { code: [description, road, latitude, longitude] } }
let chosen = []        // [{ stop, metres }] for the stops in the Bus stops setting, in the Owner's order
let names = new Map()
let timetable = null   // { at, codes, routes, services }
let routes = []
let services = new Map()
let loading = null     // { at, codes, dataset: 'services' | 'routes', page, routes, services }
const failures = new Map()

function useTimetable(value) {
  timetable = value
  routes = value?.routes ?? []
  services = new Map((value?.services ?? []).map(row => [`${row.ServiceNo}:${row.Direction}`, row]))
}

const stopFrom = (code, [Description, RoadName, Latitude, Longitude]) => ({ BusStopCode: code, Description, RoadName, Latitude, Longitude })
/** The stops whose boards the module reports. */
const reported = () => chosen
/** The Owner's location setting: a place, or null for None. */
const placeOf = ctx => {
  const place = ctx.settings?.place
  return place && Number.isFinite(place.latitude) && Number.isFinite(place.longitude) ? place : null
}

/** Every stop, from today's saved list or LTA; yesterday's list if LTA can't be reached. */
async function loadStops(ctx) {
  const now = ctx.now()
  if (index && now - index.at < day) return index
  const saved = await ctx.store.get('stops')
  if (saved?.all && now - saved.at < day) return (index = saved)
  try {
    const all = await allStops(ctx)
    if (!all.length) throw new LtaError('LTA DataMall returned no bus stops', 200)
    index = { at: now, all: Object.fromEntries(all.map(stop => [stop.BusStopCode, [stop.Description, stop.RoadName, stop.Latitude, stop.Longitude]])) }
    await ctx.store.set('stops', index)
    return index
  } catch (error) {
    if (error?.rejectedKey) throw new Error('LTA DataMall turned the account key down.')
    if (!saved?.all) throw error
    ctx.log('warn', `Bus stops: ${error.message}; using the list from ${new Date(saved.at).toISOString()}`)
    return (index = saved)
  }
}

/**
 * Lists the stops the Owner added on the Settings tab, in their order, then the trains. A new connection has no stops. Saving the settings
 * runs this again without a reconnect, so stops come and go as resources.
 */
export async function catalog(ctx) {
  const { all } = await loadStops(ctx)
  names = new Map(Object.entries(all).map(([code, [description]]) => [code, description]))
  const place = placeOf(ctx)
  chosen = []
  for (const item of Array.isArray(ctx.settings?.stops) ? ctx.settings.stops : []) {
    const row = all[item.value]
    if (!row) { ctx.log('warn', `Bus stops: LTA has no stop ${item.value}`); continue }
    const stop = stopFrom(item.value, row)
    chosen.push({ stop, metres: place ? Math.round(distance(place, { latitude: stop.Latitude, longitude: stop.Longitude })) : null })
  }
  useTimetable(await ctx.store.get('timetable'))
  loading = (await ctx.store.get('loading')) ?? null
  return [
    ...chosen.map(({ stop, metres }) => ({ key: stop.BusStopCode, label: stopLabel(stop, metres), capabilities: [capability] })), ...trainResources,
  ].map((resource, order) => ({ ...resource, order }))
}

const away = metres => metres < 950 ? `${Math.max(10, Math.round(metres / 10) * 10)} m` : `${(metres / 1000).toFixed(1)} km`

/**
 * The search on the Settings tab's Bus stops: stops whose code starts with, or whose name or road contains, what the
 * Owner typed. With a location, nearest first, and an empty search lists the nearest. Without one it needs a name or
 * code. `ctx.settings` holds the Owner's unsaved values, so a location just picked already sorts.
 */
export async function options(ctx, key, { query }) {
  if (key !== 'stops') return []
  if (!index) {
    const saved = await ctx.store.get('stops')
    if (!saved?.all) throw new Error('Bus stops are still loading. Try again in a moment.')
    index = saved
  }
  const words = String(query ?? '').trim().toLowerCase()
  const place = placeOf(ctx)
  if (!words && !place) return []
  const found = []
  for (const code in index.all) {
    const [description, road, latitude, longitude] = index.all[code]
    if (words && !code.startsWith(words) && !String(description).toLowerCase().includes(words) && !String(road).toLowerCase().includes(words)) continue
    // Without a location: the code typed, then codes that start with it, then names that start with it, then the rest.
    const name = String(description).toLowerCase()
    const rank = code === words ? 0 : code.startsWith(words) ? 1 : name.startsWith(words) ? 2 : 3
    found.push({ code, description, road, rank, metres: place ? distance(place, { latitude, longitude }) : 0 })
  }
  if (place) found.sort((a, b) => a.metres - b.metres)
  else found.sort((a, b) => a.rank - b.rank || (String(a.description) < String(b.description) ? -1 : String(a.description) > String(b.description) ? 1 : 0) || (a.code < b.code ? -1 : 1))
  return found.slice(0, maxOptions).map(stop => ({
    value: stop.code, label: String(stop.description || 'Bus stop').slice(0, 120), ...(stop.road ? { detail: String(stop.road).slice(0, 120) } : {}),
    ...(place ? { meta: away(stop.metres) } : {}), ...(place && !words ? { group: 'Nearest first' } : {}),
  }))
}

/** Every train resource asked for, from one call. Like a stop, they keep their last report through two misses. */
async function refreshTrains(ctx, keys) {
  const now = new Date(ctx.now())
  const capabilityOf = key => key === trainsKey ? trainsCapability : lineCapability
  try {
    const troubles = readAlerts(await get(ctx, 'TrainServiceAlerts'), now)
    failures.set(trainsKey, 0)
    return keys.map(key => ({
      key, capability: capabilityOf(key), value: key === trainsKey ? trainsReport(troubles, now) : lineReport(key.slice(linePrefix.length), troubles, now),
    }))
  } catch (error) {
    const count = (failures.get(trainsKey) ?? 0) + 1
    failures.set(trainsKey, count)
    if (count === 1) ctx.log('warn', `Trains: ${error?.rejectedKey ? 'LTA DataMall turned the account key down.' : error.message}`)
    return count >= 3 ? keys.map(key => ({ key, capability: capabilityOf(key), value: null })) : []
  }
}

/** Each stop's board. A stop LTA can't answer for keeps its last board through two misses, then reads as unavailable. */
export async function refresh(ctx, keys) {
  const now = new Date(ctx.now())
  const byCode = new Map(reported().map(({ stop }) => [stop.BusStopCode, stop]))
  // The trains are one more request beside the stops', in the same pool.
  const trainKeys = keys.filter(isTrain), tasks = [...keys.filter(key => !isTrain(key)), ...(trainKeys.length ? [trainsKey] : [])]
  const reports = await pool(tasks, async key => {
    if (key === trainsKey) return refreshTrains(ctx, trainKeys)
    const stop = byCode.get(key)
    if (!stop) return { key, capability, value: null }
    try {
      const arrival = await get(ctx, `v3/BusArrival?BusStopCode=${encodeURIComponent(key)}`)
      failures.set(key, 0)
      return { key, capability, value: boardReport({ stop, arrival, routes, services, names, now }) }
    } catch (error) {
      const count = (failures.get(key) ?? 0) + 1
      failures.set(key, count)
      if (count === 1) ctx.log('warn', `Stop ${key}: ${error?.rejectedKey ? 'LTA DataMall turned the account key down.' : error.message}`)
      return count >= 3 ? { key, capability, value: null } : null
    }
  })
  await loadTimetable(ctx).catch(error => ctx.log('warn', `Timetable: ${error.message}`))
  return reports.flat().filter(Boolean)
}

/**
 * Loads a few pages of services, then routes, each refresh. Routes name destinations and tell "no estimate" from
 * "not running"; until they load, every service without a time reads as no estimate. Reloads once a day.
 */
async function loadTimetable(ctx) {
  const now = ctx.now()
  const wanted = new Set(reported().map(({ stop }) => stop.BusStopCode))
  // A stop added since the timetable loaded needs its routes, so a new stop loads it again.
  const covered = codes => [...wanted].every(code => codes?.includes(code))
  if (loading && !covered(loading.codes)) loading = null
  if (!loading) {
    if (timetable && now - timetable.at < day && covered(timetable.codes)) return
    loading = { at: now, codes: [...wanted], dataset: 'services', page: 0, routes: [], services: [] }
  }
  const pages = Array.from({ length: pagesPerRefresh }, (_, offset) => loading.page + offset)
  const dataset = loading.dataset === 'services' ? 'BusServices' : 'BusRoutes'
  const fetched = await pool(pages, page => get(ctx, `${dataset}?$skip=${page * pageSize}`).then(rows))
  let done = false
  for (const list of fetched) {
    if (loading.dataset === 'services') loading.services.push(...list.map(compactService))
    else for (const row of list) if (loading.codes.includes(row.BusStopCode)) loading.routes.push(compactRoute(row))
    if (list.length < pageSize) { done = true; break }
  }
  loading.page += pagesPerRefresh
  if (done && loading.dataset === 'services') loading = { ...loading, dataset: 'routes', page: 0 }
  else if (done || loading.page >= 200) {
    const next = { at: loading.at, codes: loading.codes, routes: loading.routes, services: loading.services }
    await ctx.store.set('timetable', next)
    await ctx.store.delete('loading')
    useTimetable(next)
    loading = null
    ctx.log('info', `Timetable loaded: ${next.services.length} services, ${next.routes.length} routes at the listed stops`)
    return
  }
  await ctx.store.set('loading', loading)
}
