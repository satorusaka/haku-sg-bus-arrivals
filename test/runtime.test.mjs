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

async function start(store = new Map(), { key = testKey, household = home, extraStops } = {}) {
  const validated = await release()
  const logs = []
  const runner = await startRunner({
    code: readFileSync(resolve(root, validated.manifest.runtime.module.path), 'utf8'),
    runtime: runtimeDeclarationFromManifest(validated.manifest), values: { accountKey: key, ...(extraStops === undefined ? {} : { extraStops }) }, household, store,
    onLog: (level, message) => logs.push(`${level} ${message}`),
    // The test refreshes back to back, not every 30 s, so it lifts the request rate; CPU and wall budgets stay as shipped.
    limits: { ...defaultRunnerLimits, burst: 100_000, perMinute: 100_000 },
    resolve: async name => name === host ? ['203.117.0.10'] : [],
    ca: [tls.cert],
    route: name => name === host ? { address: '127.0.0.1', port: server.address().port } : undefined,
  })
  return { runner, logs }
}

test('the module lists the 20 nearest stops and reports boards Haku accepts, inside its budgets', { skip: !hasOpenssl }, async () => {
  seen.length = 0
  const store = new Map()
  const { runner, logs } = await start(store)
  try {
    const listed = await runner.call('catalog', [])
    assert.equal(listed.error, undefined)
    assert.equal(listed.value.length, 20)
    assert.deepEqual(listed.value.slice(0, 3).map(resource => [resource.key, resource.order]), [['83139', 0], ['83131', 1], ['82009', 2]])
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
    assert.equal(first.length, 20)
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
    assert.equal((await again.runner.call('catalog', [])).value.length, 20)
    const result = await again.runner.call('refresh', [['83139']])
    assert.equal(result.value[0].value.stop.code, '83139')
    assert.deepEqual([...new Set(seen.map(request => request.path.split('/').pop()))], ['BusArrival'])
  } finally { again.runner.stop() }
})

test('stops added by code in Extra bus stops come first and get boards and routes', { skip: !hasOpenssl }, async () => {
  const store = new Map()
  // 84009 and 83139 are among the nearest anyway; 10500 is a filler stop far away; 99999 doesn't exist.
  const { runner, logs } = await start(store, { extraStops: '84009, 10500;99999 83139 84009' })
  try {
    const listed = await runner.call('catalog', [])
    assert.equal(listed.error, undefined)
    assert.deepEqual(listed.value.slice(0, 4).map(resource => [resource.key, resource.order]), [['84009', 0], ['10500', 1], ['83139', 2], ['83131', 3]])
    assert.match(listed.value[0].label, /^Bedok Int · 84009 · \d+(\.\d)? km$/)
    assert.equal(listed.value.filter(resource => resource.key === '83139').length, 1, 'a nearby stop typed again is listed once')
    assert.equal(listed.value.length, 21, 'the 20 nearest (84009 and 83139 among them) and 10500')
    assert.ok(logs.some(line => line.includes('no stop 99999')), logs.join('\n'))
    const result = await runner.call('refresh', [['84009', '10500']])
    assert.deepEqual(result.value.map(report => [report.key, report.value.stop.code]), [['84009', '84009'], ['10500', '10500']])
    for (let tick = 0; tick < 20 && !logs.some(line => line.includes('Timetable loaded')); tick++) await runner.call('refresh', [['84009']])
    const timetable = JSON.parse(store.get('timetable'))
    assert.ok(timetable.codes.includes('10500') && timetable.routes.some(row => row.BusStopCode === '10500'), 'routes for the added stop')
  } finally { runner.stop() }
})

test('catalog fails clearly on a key LTA turns down or with no household location', { skip: !hasOpenssl }, async () => {
  rejectKey = 'wrong-key-not-real'
  try {
    const wrong = await start(new Map(), { key: rejectKey })
    try { assert.match((await wrong.runner.call('catalog', [])).error, /turned the account key down/) } finally { wrong.runner.stop() }
  } finally { rejectKey = null }
  const nowhere = await start(new Map(), { household: null })
  try { assert.match((await nowhere.runner.call('catalog', [])).error, /household location/) } finally { nowhere.runner.stop() }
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
