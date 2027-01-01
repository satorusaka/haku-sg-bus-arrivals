// Runs the module in Haku's own sandbox with haku-sdk's testing kit, against a made-up LTA DataMall at full size: about
// 5,000 stops and 26,000 route rows, so the CPU and wall-clock budgets are tested for real.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startModule } from 'haku-sdk/testing'
import { boardReport } from '../runtime/board.mjs'
import { arrivals, trainLineMap, trains } from '../src/capability.ts'
import { arrival, routes as fixtureRoutes, services as fixtureServices, stops as fixtureStops } from './fixtures/lta.mjs'

const home = { latitude: 1.3246, longitude: 103.9035, timeZone: 'Asia/Singapore' }
const testKey = 'test-account-key-not-real'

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

/** Pages of 500, as DataMall sends them. */
const page = (list, url) => {
  const skip = Number(url.searchParams.get('$skip') ?? 0)
  return { 'odata.metadata': 'x', value: list.slice(skip, skip + 500) }
}
function dataMall({ url }) {
  const stop = url.searchParams.get('BusStopCode')
  switch (url.pathname.replace('/ltaodataservice/', '')) {
    case 'v3/BusArrival': return Response.json(stop === '83139' ? arrival : { BusStopCode: stop, Services: [] })
    case 'BusStops': return Response.json(page(stops, url))
    case 'BusRoutes': return Response.json(page(routes, url))
    case 'TrainServiceAlerts': return Response.json({ value: { Status: 1, AffectedSegments: [], Message: [] } })
    case 'BusServices': return Response.json(page(services, url))
    default: return new Response('', { status: 404 })
  }
}
const datasets = module => module.requests.map(({ url }) => url.pathname.split('/').pop())
/** What the module lists or reports for bus stops, without the trains it always has. */
const isTrain = ({ key }) => key === 'trains' || key.startsWith('train-line.')
const stopsOnly = list => list.filter(item => !isTrain(item))
const loaded = module => module.logs.some(({ message }) => message.includes('Timetable loaded'))
/** CPU of the slowest call to a handler. */
const cpu = (module, handler) => Math.max(...module.calls.filter(call => call.handler === handler).map(call => call.cpuMs))

const start = ({ store, stopCodes = ['83139', '83131', '82009'], place = { mode: 'household' }, respond = dataMall } = {}) => startModule({
  settings: { accountKey: testKey, place, stops: stopCodes.map(code => ({ value: code, label: stops.find(stop => stop.BusStopCode === code)?.Description ?? code })) },
  household: home, store, respond,
  // The test refreshes back to back, not every 30 s, so it lifts the request rate; CPU and wall budgets stay as shipped.
  limits: { burst: 100_000, perMinute: 100_000 },
})

test('the module lists the stops the Owner added, in their order, and reports boards inside its budgets', async () => {
  const store = new Map()
  {
    await using module = await start({ store })
    const listed = stopsOnly(await module.catalog())
    assert.deepEqual(listed.map(resource => [resource.key, resource.order]), [['83139', 0], ['83131', 1], ['82009', 2]])
    assert.match(listed[0].label, /^Blk 101 · 83139 · \d+ m$/)
    assert.ok(module.requests.every(({ headers }) => headers.accountkey === testKey), 'LTA gets the household’s own key')
    assert.ok(datasets(module).filter(name => name === 'BusStops').length >= 11, 'every page of stops')

    // The timetable loads over several refreshes.
    assert.equal(stopsOnly(await module.refresh()).length, 3)
    for (let tick = 0; tick < 20 && !loaded(module); tick++) await module.refresh()
    assert.ok(loaded(module), JSON.stringify(module.logs))
    const board = (await module.refresh()).find(report => report.key === '83139').value
    assert.ok(cpu(module, 'catalog') < 2000, `catalog CPU ${Math.round(cpu(module, 'catalog'))} ms`)
    assert.ok(cpu(module, 'refresh') < 250, `refresh CPU ${Math.round(cpu(module, 'refresh'))} ms`)

    const expected = boardReport({
      stop: fixtureStops[0], arrival, routes: fixtureRoutes.filter(row => row.BusStopCode === '83139'),
      services: new Map(services.map(row => [`${row.ServiceNo}:${row.Direction}`, row])),
      names: new Map(stops.map(stop => [stop.BusStopCode, stop.Description])), now: new Date(module.now),
    })
    const shape = report => [report.first, ...report.later].map(({ no, destination, loop, next, then, load }) => ({ no, destination, loop, next, then, load }))
      .sort((a, b) => a.no.localeCompare(b.no))
    assert.deepEqual(shape(board), shape(expected), 'the timetable names destinations and adds services LTA left out')
    assert.ok(board.later.some(service => service.no === '854'), '854 comes from the routes')

    assert.deepEqual([...store.keys()].sort(), ['stops', 'timetable'])
    assert.ok(![...store.values()].some(value => value.includes(testKey)), 'the key is never stored')
    assert.ok(!module.logs.some(({ message }) => message.includes(testKey)), 'the key is never logged')
    assert.ok([...store.values()].reduce((sum, value) => sum + value.length, 0) < 2 * 1024 * 1024, 'the store fits its quota')
  }

  // A restart reads the saved stops and timetable instead of loading them again.
  await using again = await start({ store })
  assert.equal(stopsOnly(await again.catalog()).length, 3)
  assert.equal((await again.refresh(['83139']))[0].value.stop.code, '83139')
  assert.deepEqual([...new Set(datasets(again))], ['BusArrival'])
})

test('a new connection has no stops; the search finds them by name or code, nearest first with a location', async () => {
  const store = new Map()
  {
    await using module = await start({ store, stopCodes: [], place: { mode: 'none' } })
    assert.deepEqual(stopsOnly(await module.catalog()), [])
    // No location: nothing until the Owner types, then matches by code or name.
    assert.deepEqual(await module.search('stops'), [])
    // Codes that start with what was typed come before names that only contain it.
    const byCode = await module.search('stops', '831')
    assert.deepEqual(byCode.slice(0, 2).map(option => option.value), ['83139', '83131'])
    assert.ok(byCode.every(option => !option.meta && !option.group), JSON.stringify(byCode))
    assert.deepEqual((await module.search('stops', 'bedok int')).map(option => [option.value, option.label]), [['84009', 'Bedok Int']])
    assert.ok(cpu(module, 'options') < 250, `options CPU ${Math.round(cpu(module, 'options'))} ms`)
    await assert.rejects(module.search('other', 'bedok'), /has no search/)
  }
  {
    // With a location: an empty search lists the nearest 50, nearest first, with how far each is.
    await using located = await start({ store, stopCodes: [], place: { mode: 'custom', latitude: home.latitude, longitude: home.longitude } })
    await located.catalog()
    const nearest = await located.search('stops')
    assert.equal(nearest.length, 50)
    assert.deepEqual(nearest.slice(0, 2).map(option => option.value), ['83139', '83131'])
    assert.ok(nearest.every(option => option.group === 'Nearest first' && /^\d+(\.\d)? k?m$/.test(option.meta)), JSON.stringify(nearest[0]))
    const typed = await located.search('stops', 'filler stop 10')
    assert.ok(typed.length > 0 && typed.every(option => !option.group))
  }
  {
    // A stop the Owner adds far away (10500) gets its board and its routes; one LTA doesn't have is left out.
    await using far = await start({ store, stopCodes: ['10500', '99999', '84009'] })
    const listed = stopsOnly(await far.catalog())
    assert.deepEqual(listed.map(resource => [resource.key, resource.order]), [['10500', 0], ['84009', 1]])
    assert.match(listed[1].label, /^Bedok Int · 84009 · \d+(\.\d)? km$/)
    assert.ok(far.logs.some(({ message }) => message.includes('no stop 99999')), JSON.stringify(far.logs))
    assert.deepEqual(stopsOnly(await far.refresh()).map(report => [report.key, report.value.stop.code]), [['10500', '10500'], ['84009', '84009']])
    for (let tick = 0; tick < 20 && !loaded(far); tick++) await far.refresh(['84009'])
    const timetable = JSON.parse(store.get('timetable'))
    assert.ok(timetable.codes.includes('10500') && timetable.routes.some(row => row.BusStopCode === '10500'), 'routes for the added stop')
  }
  // Without a location a stop's name carries no distance.
  await using plain = await start({ store, stopCodes: ['84009'], place: { mode: 'none' } })
  assert.deepEqual(stopsOnly(await plain.catalog()).map(resource => resource.label), ['Bedok Int · 84009'])
})

test('catalog fails clearly on a key LTA turns down', async () => {
  await using module = await start({ respond: () => Response.json({}, { status: 401 }) })
  await assert.rejects(module.catalog(), /turned the account key down/)
})

test('a stop keeps its board through two misses and reads as unavailable on the third', async () => {
  let down = false
  await using module = await start({ respond: request => down ? new Response('', { status: 503 }) : dataMall(request) })
  await module.catalog()
  down = true
  const reports = []
  for (let tick = 0; tick < 3; tick++) reports.push(await module.refresh(['83139']))
  assert.deepEqual(reports, [[], [], [{ key: '83139', capability: arrivals.name, value: null }]])
})

test('the trains are listed after the stops, and one call to LTA answers for all of them', async () => {
  const alerts = { value: {
    Status: 2, AffectedSegments: [{ Line: 'NEL', Direction: 'HarbourFront', Stations: 'NE9,NE8,NE7,NE6', FreePublicBus: '', FreeMRTShuttle: '', MRTShuttleDirection: '' }], Message: [],
  } }
  let down = false
  await using module = await start({ respond: request => {
    if (!request.url.pathname.endsWith('TrainServiceAlerts')) return dataMall(request)
    return down ? new Response('', { status: 503 }) : Response.json(alerts)
  } })
  const listed = await module.catalog()
  assert.deepEqual(listed.map(({ order }) => order), listed.map((_, i) => i))
  assert.deepEqual(listed.slice(3).map(({ label }) => label), ['All MRT and LRT lines', 'North South Line', 'East West Line', 'North East Line', 'Circle Line', 'Downtown Line',
    'Thomson–East Coast Line', 'Bukit Panjang LRT', 'Sengkang LRT', 'Punggol LRT'])

  const before = module.requests.length
  const reports = await module.refresh(['trains', 'train-line.NEL', 'train-line.CCL'])
  assert.deepEqual(datasets(module).slice(before).filter(name => name === 'TrainServiceAlerts'), ['TrainServiceAlerts'])
  const [all, northEast, circle] = reports
  assert.deepEqual([all.capability, all.value.state, all.value.alert.stretch], [trains.name, 'down', 'Boon Keng → Dhoby Ghaut'])
  assert.deepEqual([northEast.capability, northEast.value.status, circle.value.status], [trainLineMap.name, 'down', 'ok'])

  // Trouble reading the trains leaves the buses alone.
  down = true
  const later = []
  for (let tick = 0; tick < 3; tick++) later.push(await module.refresh(['83139', 'trains']))
  assert.deepEqual(later.map(list => list.filter(isTrain)), [[], [], [{ key: 'trains', capability: trains.name, value: null }]])
  assert.ok(later.every(list => stopsOnly(list)[0].value.stop.code === '83139'))
})
