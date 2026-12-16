// Serves Haku's v3 widget preview for one widget (src/index.ts unless a source is given): every layout in dark, light and tinted at 100% and 75%, drawn from
// the widget's own preview data.
//   npm run preview [-- src/departures.ts]  (then open http://127.0.0.1:5181)
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { hakuDir, linkHaku } from './link-haku.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
await linkHaku()
// The preview checks the widget against the standard capabilities plus this extension's own.
const { arrivals: { name, ...contract } } = await import(pathToFileURL(resolve(root, 'src/capability.ts')).href)
const registry = join(await mkdtemp(join(tmpdir(), 'sgbus-preview-')), 'registry.json')
await writeFile(registry, JSON.stringify({ [name]: contract }))
const [source, ...flags] = process.argv[2]?.endsWith('.ts') ? process.argv.slice(2) : ['src/index.ts', ...process.argv.slice(2)]
spawn(process.execPath, [resolve(hakuDir, 'packages/sdk/src/v3/cli.ts'), 'preview', resolve(root, source), '--registry', registry, ...flags],
  { stdio: 'inherit', cwd: root })
