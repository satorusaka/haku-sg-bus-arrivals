// The Singapore bus arrivals adapter. Haku dials it over the Haku adapter protocol (haku.adapter.v1) and sends, in its
// hello, the household's location and the LTA account key the Owner typed in Studio. The adapter lists the bus stops
// nearest the household, nearest first, and reports each stop's arrivals every 30 seconds.
//   HAKU_ADAPTER_TOKEN=... node adapter/server.mjs
import { createHash, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { boardReport, nearestStops, stopLabel } from './board.mjs'
import { ltaClient, staticData } from './lta.mjs'

const protocol = 'haku.adapter.v1'
export const capability = 'satorusaka.sgbus.arrivals.v1'
export const adapterVersion = '1.0.0'
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const sha256 = value => createHash('sha256').update(value).digest()

/** A stable provider id from the token, so the operator needn't make one up. */
export function providerIdFrom(token) {
  const hex = sha256('satorusaka.sgbus:' + token).toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${(8 + (parseInt(hex[16], 16) & 3)).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

/**
 * Starts the adapter. Options:
 *   token: the bearer token Haku presents. nearby: how many stops to list (default 20). pollSeconds: default 30.
 *   home: { latitude, longitude } to use when Haku sends no household location. lta: an ltaClient (tests pass a fake).
 *   cacheDir: where to keep the timetable data between restarts. log: a function for one-line notes.
 */
export function startAdapter({
  token, providerInstanceId = token ? providerIdFrom(token) : undefined, port = 8080, host = '0.0.0.0', nearby = 20, pollSeconds = 30,
  home = null, lta = ltaClient(), cacheDir = null, log = () => {}, now = () => new Date(),
}) {
  if (!token || token.length > 4096 || /\s/u.test(token) || !uuid.test(providerInstanceId ?? '')) throw new Error('Set HAKU_ADAPTER_TOKEN: a bearer token with no spaces.')
  const expected = sha256('Bearer ' + token)
  const data = staticData({ client: lta, cacheDir })
  const server = createServer((request, response) => {
    if (request.url === '/health') response.writeHead(200, { 'content-type': 'text/plain' }).end('ok')
    else response.writeHead(404).end()
  })
  const adapter = new WebSocketServer({
    noServer: true, maxPayload: 256 * 1024, perMessageDeflate: false,
    handleProtocols: offered => offered.has(protocol) ? protocol : false,
  })

  server.on('upgrade', (request, socket, head) => {
    const fail = status => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
    if (request.url !== '/adapter') return fail('404 Not Found')
    if (!timingSafeEqual(sha256(request.headers.authorization ?? ''), expected)) return fail('401 Unauthorized')
    if (!request.headers['sec-websocket-protocol']?.split(/\s*,\s*/u).includes(protocol)) return fail('400 Bad Request')
    if (adapter.clients.size >= 16) return fail('503 Service Unavailable')
    adapter.handleUpgrade(request, socket, head, connection => adapter.emit('connection', connection))
  })

  adapter.on('connection', socket => {
    let generation
    let incoming = 0
    let outgoing = 0
    let timer
    let closed = false
    const handshake = setTimeout(() => socket.terminate(), 5000)
    socket.on('error', () => socket.terminate())
    socket.once('close', () => { closed = true; clearTimeout(handshake); clearTimeout(timer) })
    const send = body => {
      if (socket.readyState !== WebSocket.OPEN) return
      if (socket.bufferedAmount > 1024 * 1024) { socket.terminate(); return }
      socket.send(JSON.stringify({ v: 1, generation, seq: ++outgoing, ...body }))
    }

    /** Reads every listed stop's arrivals and reports them; a stop LTA can't answer for reads as unavailable. */
    async function report(stops, accountKey, failures) {
      const names = new Map((data.peek('stops') ?? []).map(stop => [stop.BusStopCode, stop.Description]))
      const routes = data.peek('routes') ?? []
      const services = new Map((data.peek('services') ?? []).map(row => [`${row.ServiceNo}:${row.Direction}`, row]))
      const observations = []
      for (let start = 0; start < stops.length; start += 5) {
        const batch = stops.slice(start, start + 5)
        observations.push(...await Promise.all(batch.map(async ({ stop }) => {
          const reportedAt = now().toISOString()
          try {
            const arrival = await lta.arrivals(stop.BusStopCode, accountKey)
            failures.set(stop.BusStopCode, 0)
            const value = boardReport({ stop, arrival, routes, services, names, now: now() })
            return { key: stop.BusStopCode, capability, reportedAt, availability: 'ready', value }
          } catch (error) {
            const count = (failures.get(stop.BusStopCode) ?? 0) + 1
            failures.set(stop.BusStopCode, count)
            if (count === 1) log(`Stop ${stop.BusStopCode}: ${error.message}`)
            // Keep the last board through a blip; three misses in a row read as unavailable.
            return count >= 3 ? { key: stop.BusStopCode, capability, reportedAt, availability: 'unavailable', value: null } : null
          }
        })))
      }
      const ready = observations.filter(Boolean)
      for (let start = 0; start < ready.length; start += 100) send({ type: 'observations', observations: ready.slice(start, start + 100) })
    }

    async function begin(frame) {
      const accountKey = typeof frame.settings?.accountKey === 'string' ? frame.settings.accountKey.trim() : ''
      const place = validPlace(frame.household) ?? home
      if (!accountKey) { log('Haku sent no LTA account key: is the extension’s adapter settings field filled in?'); socket.close(1008); return }
      if (!place) { log('No location: set the household location in Haku, or SGBUS_LATITUDE and SGBUS_LONGITUDE.'); socket.close(1008); return }
      // Check the key before saying ready, so a wrong key fails Studio's connection test instead of saving.
      // Haku waits 5 seconds for ready, so a slow answer doesn't hold it up; a wrong key then shows on the next calls.
      try { await Promise.race([lta.arrivals('83139', accountKey), new Promise(resolve => setTimeout(resolve, 3500).unref())]) }
      catch (error) {
        log(error?.rejectedKey ? 'LTA DataMall turned the account key down.' : error.message)
        socket.close(error?.rejectedKey ? 1008 : 1011)
        return
      }
      if (closed) return
      clearTimeout(handshake)
      send({ type: 'ready', major: 1, adapterName: 'Singapore bus arrivals', adapterVersion, providerInstanceId, capabilities: [capability] })
      let stops
      try { stops = nearestStops(await data.stops(accountKey), place, nearby) }
      catch (error) { log(`Bus stops: ${error.message}`); socket.close(1011); return }
      if (closed) return
      const snapshotId = randomUUID()
      send({ type: 'catalog', snapshotId, batch: 0, final: true, resources: stops.map(({ stop, metres }, order) => ({
        key: stop.BusStopCode, label: stopLabel(stop, metres), capabilities: [capability], order,
      })) })
      // Routes and services name destinations and tell "no estimate" from "not running"; they load in the background.
      void Promise.allSettled([data.routes(accountKey), data.services(accountKey)]).then(results => {
        for (const result of results) if (result.status === 'rejected') log(`Timetable: ${result.reason?.message}`)
      })
      const failures = new Map()
      await report(stops, accountKey, failures)
      send({ type: 'baseline.end', snapshotId })
      const tick = async () => {
        if (closed) return
        await report(stops, accountKey, failures).catch(error => log(error.message))
        if (!closed) timer = setTimeout(tick, pollSeconds * 1000)
      }
      timer = setTimeout(tick, pollSeconds * 1000)
    }

    socket.on('message', (raw, binary) => {
      if (binary) { socket.close(1008); return }
      let frame
      try { frame = JSON.parse(raw.toString()) }
      catch { socket.close(1008); return }
      if (frame?.v !== 1 || !Number.isSafeInteger(frame.seq) || frame.seq !== incoming + 1) { socket.close(1008); return }
      if (!generation) {
        if (frame.type !== 'hello' || !uuid.test(frame.generation) || !uuid.test(frame.integrationId)
          || !Array.isArray(frame.supportedMajors) || frame.supportedMajors.length !== 1 || frame.supportedMajors[0] !== 1) {
          socket.close(1008)
          return
        }
        generation = frame.generation
        incoming = frame.seq
        void begin(frame).catch(error => { log(error.message); socket.close(1011) })
        return
      }
      if (frame.generation !== generation) { socket.close(1008); return }
      incoming = frame.seq
      if (frame.type === 'ping' && uuid.test(frame.nonce)) send({ type: 'pong', nonce: frame.nonce })
      else if (frame.type === 'invoke' && uuid.test(frame.invocationId)) send({ type: 'result', invocationId: frame.invocationId, outcome: 'declined' })
      else socket.close(1008)
    })
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => resolve({
      port: server.address().port,
      close: () => new Promise(done => {
        for (const socket of adapter.clients) socket.terminate()
        adapter.close()
        server.close(() => done())
      }),
    }))
  })
}

function validPlace(value) {
  if (!value || typeof value !== 'object') return null
  const { latitude, longitude } = value
  return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const env = process.env
  const number = (name, fallback) => env[name] === undefined || env[name] === '' ? fallback : Number(env[name])
  const latitude = number('SGBUS_LATITUDE', null)
  const longitude = number('SGBUS_LONGITUDE', null)
  let token = env.HAKU_ADAPTER_TOKEN
  if (!token && env.HAKU_ADAPTER_TOKEN_FILE) token = (await import('node:fs')).readFileSync(env.HAKU_ADAPTER_TOKEN_FILE, 'utf8').trim()
  const running = await startAdapter({
    token,
    port: number('PORT', 8080), host: env.HOST ?? '0.0.0.0',
    nearby: Math.min(50, Math.max(1, number('SGBUS_NEARBY', 20))),
    pollSeconds: Math.max(20, number('SGBUS_POLL_SECONDS', 30)),
    home: latitude !== null && longitude !== null ? { latitude, longitude } : null,
    lta: ltaClient({ baseUrl: env.LTA_BASE_URL || undefined }),
    cacheDir: env.SGBUS_CACHE_DIR || null,
    log: line => console.log(new Date().toISOString(), line),
  })
  console.log(`Singapore bus arrivals adapter on ws://<host>:${running.port}/adapter`)
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { void running.close().then(() => process.exit(0)) })
}
