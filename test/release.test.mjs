import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { buildRelease } from '../build-release.mjs'
import { validateExtensionRelease } from './haku.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))

test('the committed release is what the SDK builds from src/index.ts, and Haku accepts it', async () => {
  const scratch = await mkdtemp(join(tmpdir(), 'sgbus-'))
  const { out, manifestPath } = await buildRelease({ out: join(scratch, 'release'), manifestPath: join(scratch, 'haku-extension.json') })
  const files = (await readdir(resolve(root, 'release'))).sort()
  assert.deepEqual((await readdir(out)).sort(), files)
  for (const file of files) assert.equal(await readFile(join(out, file), 'utf8'), await readFile(resolve(root, 'release', file), 'utf8'), `${file} is out of date: run npm run build`)
  assert.equal(await readFile(manifestPath, 'utf8'), await readFile(resolve(root, 'haku-extension.json'), 'utf8'), 'haku-extension.json is out of date: run npm run build')

  const manifest = await readFile(resolve(root, 'haku-extension.json'))
  const { repository, version } = JSON.parse(manifest)
  const validated = await validateExtensionRelease(manifest, repository, version, path => readFile(resolve(root, path)))
  assert.equal(validated.manifest.id, 'satorusaka.sgbus')
  assert.deepEqual(validated.widgets.map(widget => [widget.key, widget.formatVersion]), [
    ['satorusaka.sgbus.arrivals', 3], ['satorusaka.sgbus.departures', 3], ['satorusaka.sgbus.favourites', 3],
  ])
  // The Settings tab (2.3.0): the key, a location to sort by, and the stops the Owner adds.
  assert.deepEqual(validated.manifest.adapter.settings.map(({ key, type, secret, required }) => [key, type, secret, required]), [
    ['accountKey', 'text', true, true], ['place', 'location', false, false], ['stops', 'choices', false, false],
  ])
  assert.equal(validated.manifest.adapter.household, true)
  // The runtime module may reach only LTA DataMall, and only DataMall receives the key.
  const { runtime } = validated.manifest
  assert.equal(runtime.module.path, 'release/runtime.js')
  assert.deepEqual(runtime.network.map(entry => entry.host), ['datamall2.mytransport.sg'])
  assert.deepEqual(runtime.sendTo, { accountKey: ['datamall2.mytransport.sg'] })
  assert.deepEqual(runtime.local, [])
  assert.equal(runtime.actions, false)
})
