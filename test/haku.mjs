// Haku's own validators and protocol code, from the Haku checkout the release is built against (HAKU_DIR).
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { hakuDir } from '../scripts/link-haku.mjs'

const from = path => import(pathToFileURL(resolve(hakuDir, path)).href)
export const { validateExtensionRelease } = await from('apps/server/src/v1/modules/extensions/release.ts')
export const { createAdapterIngress } = await from('apps/server/src/v1/modules/integrations/adapter-ingress.ts')
export const { v2CapabilityRegistry, v2StandardCapabilities, v2ReportValidator } = await import('@haku/contracts')
export const { startRunner } = await from('apps/server/src/v1/modules/integrations/runtime/host.ts')
export const { runtimeDeclarationFromManifest } = await from('apps/server/src/v1/modules/integrations/runtime/registry.ts')
export const { defaultRunnerLimits } = await from('apps/server/src/v1/modules/integrations/runtime/protocol.ts')
