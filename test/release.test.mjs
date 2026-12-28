import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

// `haku verify` checks that the release matches the source and that Haku accepts it. These are the promises to the Owner.
const { widgets, complications, connection, runtime } = JSON.parse(await readFile(new URL('../haku-extension.json', import.meta.url), 'utf8'))

test('the release has six widgets and the Settings tab', () => {
  assert.deepEqual(widgets.map(({ path }) => path), ['arrivals', 'departures', 'favourites', 'trainmap', 'trains', 'trainstatus'].map(name => `release/satorusaka.sgbus.${name}.widget.json`))
  assert.equal(connection.household, true)
  assert.deepEqual(connection.settings.map(({ key, type, secret = false, required }) => [key, type, secret, required]), [
    ['accountKey', 'text', true, true], ['place', 'location', false, false], ['stops', 'choices', false, false],
  ])
})

test('the module may reach only LTA DataMall, and only DataMall receives the key', () => {
  assert.deepEqual(runtime.network.map(({ host }) => host), ['datamall2.mytransport.sg'])
  assert.deepEqual(runtime.sendTo, { accountKey: ['datamall2.mytransport.sg'] })
  assert.deepEqual(runtime.local ?? [], [])
  assert.equal(runtime.actions, false)
})

test('the release has three readings for full pages', () => {
  assert.deepEqual(complications.map(({ path }) => path).sort(), ['next-bus', 'train-line', 'trains'].map(name => `release/satorusaka.sgbus.${name}-reading.complication.json`))
})
