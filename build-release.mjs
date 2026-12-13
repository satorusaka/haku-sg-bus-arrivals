// Builds the release files from src/index.ts with the Haku SDK and writes haku-extension.json, at the repository root,
// with their digests. Haku installs from the root manifest of the tag v<version>.
//   npm run build  (HAKU_DIR points at a Haku checkout; default ../Haku)
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hakuDir, linkHaku } from './scripts/link-haku.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
export const version = '1.0.0'

/** The adapter's needs, which Studio asks for when someone adds the integration. */
export const adapter = {
  household: true,
  settings: [{ key: 'accountKey', label: 'LTA account key', secret: true, required: true, maxLength: 64 }],
}

export async function buildRelease({ out = resolve(root, 'release'), manifestPath = resolve(root, 'haku-extension.json') } = {}) {
  await linkHaku()
  await mkdir(out, { recursive: true })
  for (const file of await readdir(out)) if (file.endsWith('.json')) await rm(resolve(out, file))
  execFileSync(process.execPath, [resolve(hakuDir, 'packages/sdk/src/cli.ts'), 'build', resolve(root, 'src/index.ts'), '--out', out], { stdio: 'inherit', cwd: root })
  const base = resolve(manifestPath, '..')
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
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
  return { out, manifestPath }
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) await buildRelease()
