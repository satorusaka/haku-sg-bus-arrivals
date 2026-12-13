// Serves the Haku SDK's widget preview for src/index.ts: every layout in every display style, with sample data.
//   npm run preview  (then open http://127.0.0.1:5180)
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hakuDir, linkHaku } from './link-haku.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
await linkHaku()
spawn(process.execPath, [resolve(hakuDir, 'packages/sdk/src/cli.ts'), 'preview', resolve(root, 'src/index.ts'), ...process.argv.slice(2)], { stdio: 'inherit', cwd: root })
