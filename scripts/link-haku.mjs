// Links @haku/sdk and @haku/contracts from a Haku checkout, since Haku doesn't publish them to npm.
//   HAKU_DIR=../Haku node scripts/link-haku.mjs
import { mkdir, readlink, rm, stat, symlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
export const hakuDir = resolve(root, process.env.HAKU_DIR ?? '../Haku')

export async function linkHaku() {
  await stat(resolve(hakuDir, 'packages/sdk/src/v3/cli.ts')).catch(() => {
    throw new Error(`No Haku checkout at ${hakuDir}. Clone https://github.com/satorusaka/Haku there, run npm ci in it, or set HAKU_DIR.`)
  })
  await mkdir(resolve(root, 'node_modules/@haku'), { recursive: true })
  for (const name of ['sdk', 'contracts']) {
    const link = resolve(root, 'node_modules/@haku', name)
    const target = resolve(hakuDir, 'packages', name)
    // Leave a correct link alone: tests running side by side import through it.
    if (await readlink(link).then(current => resolve(root, 'node_modules/@haku', current) === target, () => false)) continue
    await rm(link, { recursive: true, force: true })
    await symlink(target, link, 'dir')
  }
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  await linkHaku()
  console.log(`Linked @haku/sdk and @haku/contracts from ${hakuDir}`)
}
