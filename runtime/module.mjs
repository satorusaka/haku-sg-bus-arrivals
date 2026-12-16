// The Singapore bus arrivals runtime module: the adapter's job, run by Haku in its sandbox (ADR-041), so there is no
// container to run. Haku calls `catalog` once when the connection starts and `refresh` every 30 seconds with the
// listed stops. Built into release/runtime.js by build-release.mjs with the SDK's runtime preset.
//
// Budgets: catalog has 2 s of CPU and refresh 250 ms, each with 15 s of wall time and at most 4 requests in flight.
// Bus stops (about 11 pages of 500) load in catalog. Routes (about 55 pages) are too many for one call, so they load
// eight pages per refresh, keeping only rows for the listed stops, and are saved as they go so a restart resumes.
import { boardReport, distance, nearestStops, stopLabel } from '../adapter/board.mjs'

export const capability = 'satorusaka.sgbus.arrivals.v1'
const base = 'https://datamall2.mytransport.sg/ltaodataservice'
const day = 24 * 60 * 60 * 1000
const pageSize = 500
const nearby = 20
/** Requests at once: Haku refuses a fifth. */
const parallel = 4
/** Timetable pages fetched per refresh, after the arrivals. */
const pagesPerRefresh = 8
/** A move further than this lists the stops again. */
const movedMetres = 100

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

function far(a, b) {
  const rad = Math.PI / 180
  const dy = (a.latitude - b.latitude) * 111_320
  const dx = (a.longitude - b.longitude) * 111_320 * Math.cos(a.latitude * rad)
  return Math.hypot(dx, dy) > movedMetres
}

// What the module holds between calls. Haku keeps one sandbox for the connection, so this lives until it restarts;
// ctx.store keeps the same things across restarts.
let listed = null      // { at, place, stops: [{ stop, metres }], all: { code: [description, road, latitude, longitude] } }
let extras = []        // [{ stop, metres }] for the codes in the Extra bus stops setting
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

/** At most this many extra stops, so refresh stays inside its budget. */
const maxExtras = 10
/** The five-digit stop codes in the Extra bus stops setting, in the order typed, without repeats. */
export function extraCodes(setting) {
  const codes = typeof setting === 'string' ? setting.match(/\b\d{5}\b/g) ?? [] : []
  return [...new Set(codes)].slice(0, maxExtras)
}

const stopFrom = (code, [Description, RoadName, Latitude, Longitude]) => ({ BusStopCode: code, Description, RoadName, Latitude, Longitude })
/** The stops whose boards the module reports: the extras first, then the nearest. */
const reported = () => [...extras, ...(listed?.stops ?? []).filter(({ stop }) => !extras.some(extra => extra.stop.BusStopCode === stop.BusStopCode))]

/**
 * Lists the stops nearest the household, nearest first, after any stops the Owner added by code in the extension's
 * Extra bus stops setting. A changed setting reconnects, so the catalog runs again.
 */
export async function catalog(ctx) {
  const home = ctx.household
  if (!home) throw new Error('Set the household location in Haku first: the stops listed are the ones nearest it.')
  const now = ctx.now()
  const saved = await ctx.store.get('stops')
  if (saved?.all && now - saved.at < day && !far(saved.place, home)) listed = saved
  else {
    try {
      const all = await allStops(ctx)
      if (!all.length) throw new LtaError('LTA DataMall returned no bus stops', 200)
      const nearest = nearestStops(all, home, nearby).map(({ stop, metres }) => ({ stop, metres: Math.round(metres) }))
      listed = {
        at: now, place: { latitude: home.latitude, longitude: home.longitude }, stops: nearest,
        all: Object.fromEntries(all.map(stop => [stop.BusStopCode, [stop.Description, stop.RoadName, stop.Latitude, stop.Longitude]])),
      }
      await ctx.store.set('stops', listed)
    } catch (error) {
      if (error?.rejectedKey) throw new Error('LTA DataMall turned the account key down.')
      // Keep yesterday's list if LTA is unreachable and the household hasn't moved.
      if (!saved?.all || far(saved.place, home)) throw error
      ctx.log('warn', `Bus stops: ${error.message}; using the list from ${new Date(saved.at).toISOString()}`)
      listed = saved
    }
  }
  names = new Map(Object.entries(listed.all).map(([code, [description]]) => [code, description]))
  extras = []
  for (const code of extraCodes(ctx.settings?.extraStops)) {
    const row = listed.all[code]
    if (!row) { ctx.log('warn', `Extra bus stops: LTA has no stop ${code}`); continue }
    const stop = stopFrom(code, row)
    extras.push({ stop, metres: Math.round(distance(home, { latitude: stop.Latitude, longitude: stop.Longitude })) })
  }
  useTimetable(await ctx.store.get('timetable'))
  loading = (await ctx.store.get('loading')) ?? null
  return reported().map(({ stop, metres }, order) => ({ key: stop.BusStopCode, label: stopLabel(stop, metres), capabilities: [capability], order }))
}

/** Each stop's board. A stop LTA can't answer for keeps its last board through two misses, then reads as unavailable. */
export async function refresh(ctx, keys) {
  const now = new Date(ctx.now())
  const byCode = new Map(reported().map(({ stop }) => [stop.BusStopCode, stop]))
  const reports = await pool(keys, async key => {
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
  return reports.filter(Boolean)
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
