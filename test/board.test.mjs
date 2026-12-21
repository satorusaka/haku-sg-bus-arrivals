import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { boardReport, distance, nearestStops, operating, stopLabel } from '../runtime/board.mjs'
import { arrival, now, routes, services, stops } from './fixtures/lta.mjs'
import { v2CapabilityRegistry, v2ReportValidator } from './haku.mjs'

const definition = JSON.parse(await readFile(new URL('../release/satorusaka.sgbus.arrivals.v1.capability.json', import.meta.url), 'utf8'))
const names = new Map(stops.map(stop => [stop.BusStopCode, stop.Description]))
const serviceMap = new Map(services.map(row => [`${row.ServiceNo}:${row.Direction}`, row]))
/** Every service on a board, in order. */
const everyService = report => report.first ? [report.first, ...report.later] : []
const board = (overrides = {}) => boardReport({ stop: stops[0], arrival, routes, services: serviceMap, names, now, ...overrides })

test('nearest stops come nearest first and skip stops with no location', () => {
  const near = nearestStops(stops, { latitude: 1.3246, longitude: 103.9035 }, 3)
  assert.deepEqual(near.map(entry => entry.stop.BusStopCode), ['83139', '83131', '82009'])
  assert.ok(near[0].metres < 20)
  assert.equal(stopLabel(near[1].stop, near[1].metres), 'Opp Blk 101 · 83131 · 70 m')
  assert.equal(stopLabel(stops[2], 2900), 'Bedok Int · 84009 · 2.9 km')
  assert.ok(Math.abs(distance({ latitude: 1.3, longitude: 103.8 }, { latitude: 1.31, longitude: 103.8 }) - 1112) < 2)
})

test('the board sorts by next bus and keeps services with no time at the bottom', () => {
  const report = board()
  // The soonest is the board's hero; the rest follow in the same order.
  assert.deepEqual([report.first.no, report.first.status], ['15', 'ok'])
  assert.deepEqual(report.later.map(s => [s.no, s.status]), [
    ['155', 'ok'], ['2', 'ok'], ['854', 'noEstimate'], ['9', 'notInOperation'],
  ])
  assert.deepEqual(report.stop, { code: '83139', name: 'Blk 101', road: 'Upp Changi Rd' })
  // The lists with no hero read every service, first included.
  assert.deepEqual(report.services, [report.first, ...report.later])
  assert.deepEqual(report.byNumber.map(s => s.no), ['2', '9', '15', '155', '854'])
})

test('each service carries what LTA says about its next bus and the one after', () => {
  const [loop, trunk, last, noEstimate] = everyService(board())
  // A loop service shows where it turns, from Bus Services.
  assert.equal(loop.loop, true)
  assert.equal(loop.destination, 'Pasir Ris Dr 1')
  assert.equal(loop.load, 'full')
  assert.equal(loop.thenLive, false, 'NextBus2 comes from the timetable')
  assert.equal(trunk.destination, 'Bedok Int')
  assert.equal(trunk.deck, 'Double deck')
  assert.equal(trunk.load, 'standing')
  assert.equal(trunk.next, '2024-08-14T16:45:23+08:00')
  assert.equal(trunk.then, '2024-08-14T17:01:38+08:00')
  assert.equal(trunk.lastBus, false)
  // Service 2's next bus is its last today.
  assert.equal(last.nextLive, false)
  assert.equal(last.lastBus, true)
  assert.equal(last.then, null)
  assert.equal(noEstimate.destination, 'Toa Payoh Int')
  assert.equal(noEstimate.next, null)
  assert.equal(noEstimate.load, null)
})

test('operating hours follow the day type and run past midnight', () => {
  const row = routes[0]
  assert.equal(operating(row, new Date('2024-08-14T12:00:00+08:00')), true)
  assert.equal(operating(row, new Date('2024-08-14T00:20:00+08:00')), true)
  assert.equal(operating(row, new Date('2024-08-14T03:00:00+08:00')), false)
  assert.equal(operating(routes[3], new Date('2024-08-17T08:00:00+08:00')), null, 'a Saturday with no timetable')
  assert.equal(operating(routes[3], new Date('2024-08-14T08:00:00+08:00')), true)
})

test('without routes yet, services LTA leaves out are simply not listed, and an empty stop is valid', () => {
  assert.deepEqual(everyService(board({ routes: [] })).map(s => s.no), ['15', '155', '2'])
  const empty = board({ arrival: { Services: [] }, routes: [] })
  assert.equal(empty.first, null)
  assert.deepEqual(empty.later, [])
})

test('every report matches the capability schema', () => {
  const registry = v2CapabilityRegistry([definition])
  const validator = v2ReportValidator(registry[definition.name])
  for (const report of [board(), board({ routes: [] }), board({ arrival: { Services: [] } })]) {
    const parsed = validator.safeParse(report)
    assert.ok(parsed.success, JSON.stringify(parsed.error?.issues))
  }
})

test('service numbers sort naturally without Intl collation', () => {
  const report = boardReport({
    stop: stops[0], arrival: { Services: [] }, now, names, services: new Map(),
    routes: ['CT8', '155', '10e', '2', '10', '9'].map(no => ({ ...routes[0], ServiceNo: no })),
  })
  assert.deepEqual(everyService(report).map(service => service.no), ['2', '9', '10', '10e', '155', 'CT8'])
})
