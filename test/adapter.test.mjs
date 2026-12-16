import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import WebSocket from 'ws'
import { ltaClient, staticData } from '../adapter/lta.mjs'
import { providerIdFrom, startAdapter } from '../adapter/server.mjs'
import { fakeLta } from './fixtures/lta.mjs'
import { createAdapterIngress, v2CapabilityRegistry, v2StandardCapabilities } from './haku.mjs'

const definition = JSON.parse(await readFile(new URL('../release/satorusaka.sgbus.arrivals.v1.capability.json', import.meta.url), 'utf8'))
const home = { latitude: 1.3246, longitude: 103.9035, timeZone: 'Asia/Singapore' }
const testKey = 'test-key-not-real'

/** Connects as Haku does, sends hello, and collects what the adapter says through Haku's own ingress. */
async function connect(t, adapter, token, hello) {
  const generation = randomUUID()
  let rejected = 0
  const ingress = createAdapterIngress(generation, { ...v2CapabilityRegistry([definition]), ...v2StandardCapabilities }, count => { rejected += count })
  const socket = new WebSocket(`ws://127.0.0.1:${adapter.port}/adapter`, 'haku.adapter.v1', { headers: { authorization: 'Bearer ' + token } })
  t.after(() => socket.terminate())
  const updates = []
  const waiting = new Set()
  socket.on('message', data => {
    const update = ingress.accept(new Uint8Array(data))
    if (update) updates.push(update)
    for (const wait of [...waiting]) wait()
  })
  const closed = new Promise(resolve => socket.once('close', code => resolve(code)))
  const until = predicate => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiting.delete(check); reject(new Error('The adapter did not answer.')) }, 3000)
    function check() {
      const found = updates.find(predicate)
      if (!found) return
      clearTimeout(timer)
      waiting.delete(check)
      resolve(found)
    }
    waiting.add(check)
    check()
  })
  let seq = 0
  const send = body => socket.send(JSON.stringify({ v: 1, generation, seq: ++seq, ...body }))
  await new Promise(resolve => socket.once('open', resolve))
  send({ type: 'hello', integrationId: randomUUID(), supportedMajors: [1], ...hello })
  return { until, send, closed, updates, rejected: () => rejected }
}

test('the adapter lists the nearest stops in order and reports their boards', async t => {
  const lta = fakeLta()
  const token = randomUUID()
  const adapter = await startAdapter({ token, port: 0, host: '127.0.0.1', nearby: 3, pollSeconds: 3600, lta })
  t.after(() => adapter.close())
  const haku = await connect(t, adapter, token, { household: home, settings: { accountKey: testKey } })

  const ready = await haku.until(update => update.type === 'ready')
  assert.deepEqual(ready.capabilities, [definition.name])
  assert.equal(ready.providerInstanceId, providerIdFrom(token))
  const catalog = await haku.until(update => update.type === 'catalog.complete')
  assert.deepEqual(catalog.resources.map(resource => [resource.key, resource.order]), [['83139', 0], ['83131', 1], ['82009', 2]])
  assert.match(catalog.resources[0].label, /^Blk 101 · 83139 · \d+ m$/)
  const baseline = await haku.until(update => update.type === 'observations')
  const board = baseline.observations.find(observation => observation.key === '83139')
  assert.equal(board.availability, 'ready')
  assert.equal(board.value.stop.code, '83139')
  assert.ok(board.value.first && board.value.later.length >= 2)
  assert.equal(haku.rejected(), 0, 'every frame and report passes Haku’s checks')
  assert.ok(lta.calls.every(call => call.key === testKey), 'LTA is called with the household’s own key')

  const ping = randomUUID()
  haku.send({ type: 'ping', nonce: ping })
  await haku.until(update => update.type === 'pong' && update.nonce === ping)
})

test('the adapter closes without a key, without a location, or when LTA turns the key down', async t => {
  const token = randomUUID()
  const notes = []
  const adapter = await startAdapter({ token, port: 0, host: '127.0.0.1', lta: fakeLta({ rejectKey: 'wrong' }), log: note => notes.push(note) })
  t.after(() => adapter.close())
  assert.equal(await (await connect(t, adapter, token, { household: home, settings: {} })).closed, 1008)
  assert.equal(await (await connect(t, adapter, token, { household: null, settings: { accountKey: testKey } })).closed, 1008)
  assert.equal(await (await connect(t, adapter, token, { household: home, settings: { accountKey: 'wrong' } })).closed, 1008)
  assert.ok(notes.some(note => note.includes('turned the account key down')))
  assert.ok(notes.every(note => !note.includes(testKey) && !note.includes('wrong')), 'the key never reaches the log')
})

test('the adapter uses its own location when Haku sends none', async t => {
  const token = randomUUID()
  const adapter = await startAdapter({ token, port: 0, host: '127.0.0.1', nearby: 1, home: { latitude: 1.3326, longitude: 103.8474 }, lta: fakeLta() })
  t.after(() => adapter.close())
  const haku = await connect(t, adapter, token, { settings: { accountKey: testKey } })
  assert.deepEqual((await haku.until(update => update.type === 'catalog.complete')).resources.map(resource => resource.key), ['52009'])
})

test('a wrong bearer token is refused before the socket opens', async t => {
  const adapter = await startAdapter({ token: randomUUID(), port: 0, host: '127.0.0.1', lta: fakeLta() })
  t.after(() => adapter.close())
  const socket = new WebSocket(`ws://127.0.0.1:${adapter.port}/adapter`, 'haku.adapter.v1', { headers: { authorization: 'Bearer nope' } })
  const status = await new Promise(resolve => socket.once('unexpected-response', (_request, response) => resolve(response.statusCode)))
  assert.equal(status, 401)
})

test('the LTA client sends the key in the AccountKey header and pages through datasets', async () => {
  const requests = []
  const fetch = async (url, init) => {
    requests.push({ url, key: init.headers.AccountKey })
    const skip = Number(new URL(url).searchParams.get('$skip') ?? 0)
    const rows = skip < 1000 ? Array.from({ length: 500 }, (_, index) => ({ BusStopCode: String(skip + index) })) : skip === 1000 ? [{ BusStopCode: 'last' }] : []
    return new Response(JSON.stringify({ value: url.includes('BusArrival') ? undefined : rows, Services: [] }), { status: 200 })
  }
  const client = ltaClient({ baseUrl: 'https://lta.example/ltaodataservice', fetch })
  const stops = await client.stops(testKey)
  assert.equal(stops.length, 1001)
  assert.ok(requests.every(request => request.key === testKey))
  assert.ok(requests.some(request => request.url === 'https://lta.example/ltaodataservice/BusStops?$skip=1000'))
  await client.arrivals('83139', testKey)
  assert.equal(requests.at(-1).url, 'https://lta.example/ltaodataservice/v3/BusArrival?BusStopCode=83139')

  const refused = ltaClient({ fetch: async () => new Response('', { status: 401 }) })
  await assert.rejects(refused.arrivals('83139', 'x'), error => error.rejectedKey === true)
})

test('timetable data is cached on disk and shared', async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'sgbus-cache-'))
  const lta = fakeLta()
  const first = staticData({ client: lta, cacheDir })
  await Promise.all([first.stops(testKey), first.stops(testKey)])
  assert.equal(lta.calls.filter(call => call.what === 'stops').length, 1)
  const second = staticData({ client: fakeLta({ rejectKey: testKey }), cacheDir })
  assert.equal((await second.stops(testKey)).length, 6, 'a restart reads the saved copy instead of calling LTA')
  const saved = await readFile(join(cacheDir, 'stops.json'), 'utf8')
  assert.ok(!saved.includes(testKey), 'the key is not saved')
})
