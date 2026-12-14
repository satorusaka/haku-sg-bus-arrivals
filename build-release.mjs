// Builds the release files from src/index.ts with the Haku SDK, bundles the runtime module from runtime/module.mjs, and
// writes haku-extension.json, at the repository root, with their digests. Haku installs from the root manifest of the
// tag v<version>.
//   npm run build  (HAKU_DIR points at a Haku checkout; default ../Haku)
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { hakuDir, linkHaku } from './scripts/link-haku.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
export const version = '1.1.0'

/** The adapter's needs, which Studio asks for when someone adds the integration. */
export const adapter = {
  household: true,
  settings: [{ key: 'accountKey', label: 'LTA account key', secret: true, required: true, maxLength: 64 }],
}

/**
 * What the runtime module may do (ADR-041). Haku runs it in its sandbox, so a household needs no adapter container:
 * Studio shows these to the Owner before install. The key goes only to LTA DataMall.
 */
export const runtime = {
  refreshSeconds: 30,
  network: [{ host: 'datamall2.mytransport.sg', purpose: 'Bus arrival times, stops and routes from LTA DataMall' }],
  location: { precision: 'precise', purpose: 'Lists the bus stops nearest your home' },
  sendTo: { accountKey: ['datamall2.mytransport.sg'] },
  storageBytes: 2 * 1024 * 1024,
  actions: false,
}
export const runtimeModulePath = 'release/runtime.js'

/** Bundles runtime/module.mjs the way Haku loads it, with the SDK's preset. */
export async function buildRuntimeModule(outfile = resolve(root, runtimeModulePath)) {
  await linkHaku()
  const { build } = await import('esbuild')
  const { runtimeModuleBuildOptions } = await import(pathToFileURL(resolve(hakuDir, 'packages/sdk/src/runtime-module.ts')).href)
  await build({ ...runtimeModuleBuildOptions(resolve(root, 'runtime/module.mjs'), outfile), absWorkingDir: root })
  return outfile
}

export async function buildRelease({ out = resolve(root, 'release'), manifestPath = resolve(root, 'haku-extension.json') } = {}) {
  await linkHaku()
  await mkdir(out, { recursive: true })
  for (const file of await readdir(out)) if (file.endsWith('.json')) await rm(resolve(out, file))
  execFileSync(process.execPath, [resolve(hakuDir, 'packages/sdk/src/cli.ts'), 'build', resolve(root, 'src/index.ts'), '--out', out], { stdio: 'inherit', cwd: root })
  const base = resolve(manifestPath, '..')
  const moduleFile = await buildRuntimeModule(resolve(out, 'runtime.js'))
  const files = (await readdir(out)).sort()
  const artifacts = async suffix => Promise.all(files.filter(file => file.endsWith(suffix)).map(async file => ({
    path: relative(base, resolve(out, file)).split('\\').join('/'),
    sha256: createHash('sha256').update(await readFile(resolve(out, file))).digest('hex'),
  })))
  const manifest = {
    formatVersion: 1,
    id: 'satorusaka.sgbus',
    title: 'Singapore bus arrivals',
    repository: 'satorusaka/haku-sg-bus-arrivals',
    version,
    compatibility: { serverMajor: 1 },
    widgets: await artifacts('.widget.json'),
    capabilities: await artifacts('.capability.json'),
    adapter,
    runtime: {
      module: {
        path: relative(base, moduleFile).split('\\').join('/'),
        sha256: createHash('sha256').update(await readFile(moduleFile)).digest('hex'),
      },
      ...runtime,
    },
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
  return { out, manifestPath }
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) await buildRelease()
