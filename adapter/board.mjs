// Turns LTA DataMall data into the satorusaka.sgbus.arrivals.v1 report. Pure functions, so tests can feed recorded
// responses. Times are Singapore time, which has no daylight saving: UTC+8 all year.

const sgt = 8 * 60 * 60 * 1000
const minute = 60 * 1000

/** Great-circle distance in metres. */
export function distance(a, b) {
  const rad = Math.PI / 180
  const dLat = (b.latitude - a.latitude) * rad
  const dLon = (b.longitude - a.longitude) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** The `count` stops nearest a place, nearest first, each with its distance in metres. */
export function nearestStops(stops, place, count) {
  return stops
    .filter(stop => Number.isFinite(stop.Latitude) && Number.isFinite(stop.Longitude) && (stop.Latitude !== 0 || stop.Longitude !== 0))
    .map(stop => ({ stop, metres: distance(place, { latitude: stop.Latitude, longitude: stop.Longitude }) }))
    .sort((a, b) => a.metres - b.metres || a.stop.BusStopCode.localeCompare(b.stop.BusStopCode))
    .slice(0, count)
}

const tidy = (text, max = 64) => String(text ?? '').replace(/[\p{Cc}\p{Cs}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max)

/** A picker label: "Opp Yishun Stn · 59073 · 120 m". */
export function stopLabel(stop, metres) {
  const name = `${tidy(stop.Description) || 'Bus stop'} · ${stop.BusStopCode}`
  if (metres === null || metres === undefined) return tidy(name, 120)
  const away = metres < 950 ? `${Math.max(10, Math.round(metres / 10) * 10)} m` : `${(metres / 1000).toFixed(1)} km`
  return tidy(`${name} · ${away}`, 120)
}

/** Minutes since midnight, Singapore time, and the schedule's day: WD, SAT or SUN. */
function clock(now) {
  const local = new Date(now.getTime() + sgt)
  const day = local.getUTCDay()
  return { minutes: local.getUTCHours() * 60 + local.getUTCMinutes(), day: day === 0 ? 'SUN' : day === 6 ? 'SAT' : 'WD' }
}
const hhmm = value => /^\d{4}$/.test(value ?? '') ? Number(value.slice(0, 2)) * 60 + Number(value.slice(2)) : null

/**
 * Whether a route row's buses run now, from its first and last bus times: true, false, or null when the timetable
 * doesn't say. A last bus after midnight belongs to the evening before. Ten minutes either side allow for late buses.
 */
export function operating(row, now) {
  const { minutes, day } = clock(now)
  const yesterday = clock(new Date(now.getTime() - 24 * 60 * minute)).day
  const window = (first, last, at) => {
    if (first === null || last === null) return null
    if (first <= last) return at >= first - 10 && at <= last + 10
    return at >= first - 10 || at <= last + 10
  }
  const today = window(hhmm(row[`${day}_FirstBus`]), hhmm(row[`${day}_LastBus`]), minutes)
  // Just after midnight, last night's late buses may still be running.
  const yesterdayLast = hhmm(row[`${yesterday}_LastBus`])
  const lateLast = yesterdayLast !== null && yesterdayLast < 4 * 60 && minutes <= yesterdayLast + 10
  return today === null ? (lateLast ? true : null) : today || lateLast
}

/** Minutes from midnight of a row's last bus today, if the timetable gives one. */
function lastBusAt(row, now) {
  return hhmm(row[`${clock(now).day}_LastBus`])
}

const loads = { SEA: 'seats', SDA: 'standing', LSD: 'full' }
const decks = { SD: 'Single deck', DD: 'Double deck', BD: 'Bendy' }
const time = value => {
  if (!value) return null
  const at = new Date(value)
  return Number.isNaN(at.getTime()) ? null : value
}
/** Service numbers in natural order: 2, 9, 10, 10e, 155, CT8. Hand-rolled, since the runtime sandbox has no Intl collation. */
function byNumber(a, b) {
  const parts = text => text.match(/\d+|\D+/g) ?? []
  const [x, y] = [parts(a), parts(b)]
  for (let index = 0; index < Math.min(x.length, y.length); index++) {
    const [p, q] = [x[index], y[index]]
    if (p === q) continue
    const [pn, qn] = [/^\d/.test(p), /^\d/.test(q)]
    if (pn && qn) return Number(p) - Number(q) || p.length - q.length
    if (pn !== qn) return pn ? -1 : 1
    return p < q ? -1 : 1
  }
  return x.length - y.length
}

/**
 * The report for one stop.
 *   stop: a BusStops row. arrival: the BusArrival v3 response. routes: BusRoutes rows for this stop (may be empty before
 *   they load). services: Map of "ServiceNo:Direction" to BusServices rows. names: Map of stop code to description.
 */
export function boardReport({ stop, arrival, routes = [], services = new Map(), names = new Map(), now = new Date() }) {
  const serviceRow = (no, direction) => services.get(`${no}:${direction}`) ?? services.get(`${no}:1`)
  const nameOf = code => tidy(names.get(code)) || code || ''
  const routeRows = new Map()
  for (const row of routes) if (row.BusStopCode === stop.BusStopCode) routeRows.set(row.ServiceNo, [...(routeRows.get(row.ServiceNo) ?? []), row])

  const board = []
  const seen = new Set()
  for (const service of arrival?.Services ?? []) {
    const no = tidy(service.ServiceNo, 5)
    if (!no || seen.has(no)) continue
    seen.add(no)
    const [next, then] = [service.NextBus, service.NextBus2]
    const nextAt = time(next?.EstimatedArrival)
    const thenAt = time(then?.EstimatedArrival)
    const loop = Boolean(next?.OriginCode) && next.OriginCode === next.DestinationCode
    const info = [...services.values()].find(row => row.ServiceNo === no && row.OriginCode === next?.OriginCode) ?? serviceRow(no, 1)
    const destination = loop ? tidy(info?.LoopDesc) || nameOf(next.DestinationCode) : nameOf(next?.DestinationCode)
    const rows = routeRows.get(no) ?? []
    const last = rows.map(row => lastBusAt(row, now)).find(value => value !== null) ?? null
    const nextClock = nextAt ? clock(new Date(nextAt)).minutes : null
    board.push({
      no, destination: destination || 'Bus', loop,
      status: nextAt ? 'ok' : statusWithout(rows, now),
      next: nextAt, nextLive: Number(next?.Monitored) === 1,
      load: nextAt ? loads[next?.Load] ?? null : null,
      deck: nextAt ? decks[next?.Type] ?? null : null,
      then: nextAt ? thenAt : null, thenLive: Number(then?.Monitored) === 1,
      lastBus: Boolean(nextAt && !thenAt && last !== null && nextClock !== null && Math.abs(nextClock - last) <= 15),
    })
  }
  // Services the timetable lists at this stop but LTA left out of the arrivals: running with no estimate, or not running.
  for (const [no, rows] of routeRows) {
    if (seen.has(no)) continue
    const row = rows[0]
    const info = serviceRow(no, row.Direction)
    const loop = Boolean(info) && info.OriginCode === info.DestinationCode
    board.push({
      no: tidy(no, 5), destination: (loop ? tidy(info.LoopDesc) || nameOf(info.DestinationCode) : nameOf(info?.DestinationCode)) || 'Bus', loop,
      status: statusWithout(rows, now), next: null, nextLive: false, load: null, deck: null, then: null, thenLive: false, lastBus: false,
    })
  }

  const order = { ok: 0, noEstimate: 1, notInOperation: 2 }
  board.sort((a, b) => order[a.status] - order[b.status]
    || (a.next && b.next ? Date.parse(a.next) - Date.parse(b.next) : 0)
    || byNumber(a.no, b.no))
  const listed = board.slice(0, 36)
  const [first = null, ...later] = listed
  return {
    stop: { code: stop.BusStopCode, name: tidy(stop.Description) || stop.BusStopCode, road: tidy(stop.RoadName) || null },
    first,
    later,
    services: listed,
    byNumber: [...listed].sort((a, b) => byNumber(a.no, b.no)),
    // Every service number, in number order, for the widgets' Favourites setting to pick from.
    serviceNumbers: [...new Set([...listed].sort((a, b) => byNumber(a.no, b.no)).map(service => service.no))],
    updatedAt: now.toISOString(),
  }
}

/** LTA's advice for a service with no arrival data: No Est. Available while it runs, else Not In Operation. */
function statusWithout(rows, now) {
  const states = rows.map(row => operating(row, now))
  if (states.includes(true)) return 'noEstimate'
  if (states.length && states.every(state => state === false)) return 'notInOperation'
  return 'noEstimate'
}
