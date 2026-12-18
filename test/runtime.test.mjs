// Runs the built runtime module (release/runtime.js) in Haku's own sandbox, against a made-up LTA DataMall served over
// HTTPS at full size: about 5,000 stops and 26,000 route rows, so the CPU and wall-clock budgets are tested for real.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { boardReport } from '../adapter/board.mjs'
import { arrival, routes as fixtureRoutes, services as fixtureServices, stops as fixtureStops } from './fixtures/lta.mjs'
import { defaultRunnerLimits, runtimeDeclarationFromManifest, startRunner, v2CapabilityRegistry, v2ReportValidator, validateExtensionRelease } from './haku.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const manifestBytes = readFileSync(resolve(root, 'haku-extension.json'))
const definition = JSON.parse(readFileSync(resolve(root, 'release/satorusaka.sgbus.arrivals.v1.capability.json'), 'utf8'))
const host = 'datamall2.mytransport.sg'
const home = { latitude: 1.3246, longitude: 103.9035, timeZone: 'Asia/Singapore' }
const testKey = 'test-account-key-not-real'

let hasOpenssl = true
try { execFileSync('openssl', ['version'], { stdio: 'ignore' }) } catch { hasOpenssl = false }

// Full-size made-up datasets: the fixture rows first, then filler far from home.
const filler = (count, make) => Array.from({ length: count }, (_, index) => make(index))
const stops = [...fixtureStops, ...filler(5100, index => ({
  BusStopCode: String(10000 + index), RoadName: `Filler Rd ${index}`, Description: `Filler stop ${index}`,
  Latitude: 1.40 + (index % 100) / 1000, Longitude: 103.70 + Math.floor(index / 100) / 1000,
}))]
const hours = { WD_FirstBus: '0530', WD_LastBus: '2330', SAT_FirstBus: '0530', SAT_LastBus: '2330', SUN_FirstBus: '0600', SUN_LastBus: '2330' }
const routes = [...fixtureRoutes, ...filler(26000, index => ({
  ServiceNo: String(100 + (index % 400)), Operator: 'SBST', Direction: 1 + (index % 2), StopSequence: index % 60,
  BusStopCode: String(10000 + (index % 5100)), Distance: (index % 60) * 0.4, ...hours,
}))]
const services = [...fixtureServices, ...filler(700, index => ({
  ServiceNo: String(100 + (index % 400)), Operator: 'SBST', Direction: 1 + (index % 2), Category: 'TRUNK',
  OriginCode: '10001', DestinationCode: '10002', AM_Peak_Freq: '08-12', AM_Offpeak_Freq: '10-14', PM_Peak_Freq: '08-12', PM_Offpeak_Freq: '10-14', LoopDesc: '',
}))]

const directory = mkdtempSync(join(tmpdir(), 'sgbus-runtime-'))
let server
let tls
const seen = []
let rejectKey = null
let down = false

before(async () => {
  if (!hasOpenssl) return
  const key = join(directory, 'lta.key')
  const cert = join(directory, 'lta.pem')
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2',
    '-subj', `/CN=${host}`, '-addext', `subjectAltName=DNS:${host}`], { stdio: 'ignore' })
  tls = { key: readFileSync(key, 'utf8'), cert: readFileSync(cert, 'utf8') }
  server = createServer(tls, (req, res) => {
    const url = new URL(req.url, `https://${host}`)
    seen.push({ path: url.pathname, skip: url.searchParams.get('$skip'), key: req.headers.accountkey })
    if (down) return res.writeHead(503).end('')
    if (req.headers.accountkey === rejectKey) return res.writeHead(401).end('{}')
    const page = list => {
      const skip = Number(url.searchParams.get('$skip') ?? 0)
      return { 'odata.metadata': 'x', value: list.slice(skip, skip + 500) }
    }
    const body = url.pathname.endsWith('/v3/BusArrival')
      ? (url.searchParams.get('BusStopCode') === '83139' ? arrival : { BusStopCode: url.searchParams.get('BusStopCode'), Services: [] })
      : url.pathname.endsWith('/BusStops') ? page(stops)
        : url.pathname.endsWith('/BusRoutes') ? page(routes)
          : url.pathname.endsWith('/BusServices') ? page(services) : null
    if (!body) return res.writeHead(404).end('')
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
})
after(() => {
  server?.close()
  rmSync(directory, { recursive: true, force: true })
})

const release = async () => validateExtensionRelease(manifestBytes, 'satorusaka/haku-sg-bus-arrivals', JSON.parse(manifestBytes).version, path => readFileSync(resolve(root, path)))

const chosen = codes => JSON.stringify(codes.map(code => ({ value: code, label: stops.find(stop => stop.BusStopCode === code)?.Description ?? code })))
const homePlace = '{"mode":"household"}'

async function start(store = new Map(), { key = testKey, household = home, stopCodes = ['83139', '83131', '82009'], place = homePlace } = {}) {
  const validated = await release()
  const logs = []
  const runner = await startRunner({
    code: readFileSync(resolve(root, validated.manifest.runtime.module.path), 'utf8'),
    runtime: runtimeDeclarationFromManifest(validated.manifest), values: { accountKey: key, place, stops: chosen(stopCodes) }, household, store,
    onLog: (level, message) => logs.push(`${level} ${message}`),
    // The test refreshes back to back, not every 30 s, so it lifts the request rate; CPU and wall budgets stay as shipped.
    limits: { ...defaultRunnerLimits, burst: 100_000, perMinute: 100_000 },
    resolve: async name => name === host ? ['203.117.0.10'] : [],
    ca: [tls.cert],
    route: name => name === host ? { address: '127.0.0.1', port: server.address().port } : undefined,
  })
  return { runner, logs }
}

test('the module lists the stops the Owner added, in their order, and reports boards Haku accepts, inside its budgets', { skip: !hasOpenssl }, async () => {
  seen.length = 0
  const store = new Map()
  const { runner, logs } = await start(store)
  try {
    const listed = await runner.call('catalog', [])
    assert.equal(listed.error, undefined)
    assert.equal(listed.value.length, 3)
    assert.deepEqual(listed.value.map(resource => [resource.key, resource.order]), [['83139', 0], ['83131', 1], ['82009', 2]])
    assert.match(listed.value[0].label, /^Blk 101 · 83139 · \d+ m$/)
    assert.ok(listed.cpuMs < 2000, `catalog CPU ${Math.round(listed.cpuMs)} ms`)
    assert.ok(seen.every(request => request.key === testKey), 'LTA gets the household’s own key')
    assert.ok(seen.filter(request => request.path.endsWith('/BusStops')).length >= 11, 'every page of stops')

    const keys = listed.value.map(resource => resource.key)
    const validator = v2ReportValidator(v2CapabilityRegistry([definition])[definition.name])
    let first
    let cpu = 0
    let ticks = 0
    for (let tick = 0; tick < 20; tick++) {
      ticks = tick + 1
      const result = await runner.call('refresh', [keys])
      assert.equal(result.error, undefined, `refresh ${tick}`)
      cpu = Math.max(cpu, result.cpuMs)
      first ??= result.value
      if (logs.some(line => line.includes('Timetable loaded'))) break
    }
    assert.ok(cpu < 250, `refresh CPU ${Math.round(cpu)} ms`)
    if (process.env.SGBUS_REPORT_BUDGETS) console.log(`catalog ${Math.round(listed.cpuMs)} ms CPU, ${Math.round(listed.wallMs)} ms wall; refresh up to ${Math.round(cpu)} ms CPU; timetable after ${ticks} refreshes`)
    assert.equal(first.length, 3)
    for (const report of first) assert.equal(validator.safeParse(report.value).success, true, `report for ${report.key}`)
    assert.ok(logs.some(line => line.includes('Timetable loaded')), logs.join('\n'))

    const final = await runner.call('refresh', [keys])
    const board = final.value.find(report => report.key === '83139').value
    const expected = boardReport({
      stop: fixtureStops[0], arrival, routes: fixtureRoutes.filter(row => row.BusStopCode === '83139'),
      services: new Map(services.map(row => [`${row.ServiceNo}:${row.Direction}`, row])),
      names: new Map(stops.map(stop => [stop.BusStopCode, stop.Description])), now: new Date(),
    })
    const shape = report => [report.first, ...report.later].map(({ no, destination, loop, next, then, load }) => ({ no, destination, loop, next, then, load }))
      .sort((a, b) => a.no.localeCompare(b.no))
    assert.deepEqual(shape(board), shape(expected), 'the timetable names destinations and adds services LTA left out')
    assert.ok(board.later.some(service => service.no === '854'), '854 comes from the routes')

    const saved = [...store.keys()].sort()
    assert.deepEqual(saved, ['stops', 'timetable'])
    assert.ok(![...store.values()].some(value => value.includes(testKey)), 'the key is never stored')
    assert.ok(!logs.some(line => line.includes(testKey)), 'the key is never logged')
    assert.ok([...store.values()].reduce((sum, value) => sum + value.length, 0) < 2 * 1024 * 1024, 'the store fits its quota')
  } finally { runner.stop() }

  // A restart reads the saved stops and timetable instead of loading them again.
  seen.length = 0
  const again = await start(store)
  try {
    assert.equal((await again.runner.call('catalog', [])).value.length, 3)
    const result = await again.runner.call('refresh', [['83139']])
    assert.equal(result.value[0].value.stop.code, '83139')
    assert.deepEqual([...new Set(seen.map(request => request.path.split('/').pop()))], ['BusArrival'])
  } finally { again.runner.stop() }
})

test('a new connection has no stops; the search finds them by name or code, nearest first with a location', { skip: !hasOpenssl }, async () => {
  const store = new Map()
  const { runner } = await start(store, { stopCodes: [], place: '{"mode":"none"}' })
  try {
    const listed = await runner.call('catalog', [])
    assert.equal(listed.error, undefined)
    assert.deepEqual(listed.value, [])
    // No location: nothing until the Owner types, then matches by code or name.
    assert.deepEqual((await runner.call('options', ['stops', { query: '' }])).value, [])
    // Codes that start with what was typed come before names that only contain it.
    const byCode = await runner.call('options', ['stops', { query: '831' }])
    assert.deepEqual(byCode.value.slice(0, 2).map(option => option.value), ['83139', '83131'])
    assert.ok(byCode.value.every(option => !option.meta && !option.group), JSON.stringify(byCode.value))
    const byName = await runner.call('options', ['stops', { query: 'bedok int' }])
    assert.deepEqual(byName.value.map(option => [option.value, option.label]), [['84009', 'Bedok Int']])
    assert.ok(byName.cpuMs < 250, `options CPU ${Math.round(byName.cpuMs)} ms`)
    assert.deepEqual((await runner.call('options', ['other', { query: 'bedok' }])).value, [])
  } finally { runner.stop() }

  // With a location: an empty search lists the nearest 50, nearest first, with how far each is.
  const located = await start(store, { stopCodes: [], place: JSON.stringify({ mode: 'custom', latitude: home.latitude, longitude: home.longitude }) })
  try {
    await located.runner.call('catalog', [])
    const nearest = await located.runner.call('options', ['stops', { query: '' }])
    assert.equal(nearest.value.length, 50)
    assert.deepEqual(nearest.value.slice(0, 2).map(option => option.value), ['83139', '83131'])
    assert.ok(nearest.value.every(option => option.group === 'Nearest first' && /^\d+(\.\d)? k?m$/.test(option.meta)), JSON.stringify(nearest.value[0]))
    const typed = await located.runner.call('options', ['stops', { query: 'filler stop 10' }])
    assert.ok(typed.value.length > 0 && typed.value.every(option => !option.group))
  } finally { located.runner.stop() }

  // A stop the Owner adds far away (10500) gets its board and its routes; one LTA doesn't have is left out.
  const far = await start(store, { stopCodes: ['10500', '99999', '84009'] })
  try {
    const listed = await far.runner.call('catalog', [])
    assert.deepEqual(listed.value.map(resource => [resource.key, resource.order]), [['10500', 0], ['84009', 1]])
    assert.match(listed.value[1].label, /^Bedok Int · 84009 · \d+(\.\d)? km$/)
    assert.ok(far.logs.some(line => line.includes('no stop 99999')), far.logs.join('\n'))
    const result = await far.runner.call('refresh', [['10500', '84009']])
    assert.deepEqual(result.value.map(report => [report.key, report.value.stop.code]), [['10500', '10500'], ['84009', '84009']])
    for (let tick = 0; tick < 20 && !far.logs.some(line => line.includes('Timetable loaded')); tick++) await far.runner.call('refresh', [['84009']])
    const timetable = JSON.parse(store.get('timetable'))
    assert.ok(timetable.codes.includes('10500') && timetable.routes.some(row => row.BusStopCode === '10500'), 'routes for the added stop')
  } finally { far.runner.stop() }

  // Without a location a stop's name carries no distance.
  const plain = await start(store, { stopCodes: ['84009'], place: '{"mode":"none"}' })
  try { assert.deepEqual((await plain.runner.call('catalog', [])).value.map(resource => resource.label), ['Bedok Int · 84009']) } finally { plain.runner.stop() }
})

test('catalog fails clearly on a key LTA turns down', { skip: !hasOpenssl }, async () => {
  rejectKey = 'wrong-key-not-real'
  try {
    const wrong = await start(new Map(), { key: rejectKey })
    try { assert.match((await wrong.runner.call('catalog', [])).error, /turned the account key down/) } finally { wrong.runner.stop() }
  } finally { rejectKey = null }
})

test('a stop keeps its board through two misses and reads as unavailable on the third', { skip: !hasOpenssl }, async () => {
  const { runner } = await start()
  try {
    await runner.call('catalog', [])
    down = true
    const counts = []
    for (let tick = 0; tick < 3; tick++) counts.push((await runner.call('refresh', [['83139']])).value)
    assert.deepEqual(counts, [[], [], [{ key: '83139', capability: definition.name, value: null }]])
  } finally {
    down = false
    runner.stop()
  }
})
