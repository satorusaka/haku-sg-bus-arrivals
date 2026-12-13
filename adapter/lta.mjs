// A small LTA DataMall client. Each household's own account key is passed per call and never logged or stored.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export const defaultBaseUrl = 'https://datamall2.mytransport.sg/ltaodataservice'

export class LtaError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
  /** LTA turned the account key down. */
  get rejectedKey() { return this.status === 401 || this.status === 403 }
}

export function ltaClient({ baseUrl = defaultBaseUrl, fetch: fetcher = globalThis.fetch, timeoutMs = 10_000 } = {}) {
  async function get(path, accountKey) {
    let response
    try {
      response = await fetcher(`${baseUrl.replace(/\/$/, '')}/${path}`, {
        headers: { AccountKey: accountKey, accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      throw new LtaError(`LTA DataMall could not be reached: ${error?.name === 'TimeoutError' ? 'timed out' : 'network error'}`, 0)
    }
    if (!response.ok) throw new LtaError(`LTA DataMall answered ${response.status}`, response.status)
    try { return await response.json() }
    catch { throw new LtaError('LTA DataMall sent something that is not JSON', response.status) }
  }

  /** Every row of a paged dataset (500 a page), a few pages at a time. */
  async function all(dataset, accountKey, { concurrency = 4, maxPages = 200 } = {}) {
    const rows = []
    for (let start = 0; start < maxPages; start += concurrency) {
      const pages = await Promise.all(Array.from({ length: concurrency }, (_, offset) =>
        get(`${dataset}?$skip=${(start + offset) * 500}`, accountKey).then(body => Array.isArray(body?.value) ? body.value : [])))
      for (const page of pages) rows.push(...page)
      if (pages.some(page => page.length < 500)) return rows
    }
    return rows
  }

  return {
    arrivals: (code, accountKey) => get(`v3/BusArrival?BusStopCode=${encodeURIComponent(code)}`, accountKey),
    stops: accountKey => all('BusStops', accountKey),
    routes: accountKey => all('BusRoutes', accountKey),
    services: accountKey => all('BusServices', accountKey),
  }
}

/**
 * The timetable data every household shares: bus stops, routes and services. Loaded with whichever account key asks
 * first, kept for a day, and saved to `cacheDir` (when set) so a restart doesn't fetch it all again.
 */
export function staticData({ client, cacheDir, maxAgeMs = 24 * 60 * 60 * 1000, now = () => Date.now() }) {
  const sets = new Map()
  async function load(name, accountKey) {
    const held = sets.get(name)
    if (held && (held.loading || now() - held.at < maxAgeMs)) return held.loading ?? held.rows
    const loading = (async () => {
      const file = cacheDir ? join(cacheDir, `${name}.json`) : null
      if (file && !held) {
        const saved = await readFile(file, 'utf8').then(JSON.parse).catch(() => null)
        if (saved && Array.isArray(saved.rows) && now() - saved.at < maxAgeMs) {
          sets.set(name, { rows: saved.rows, at: saved.at })
          return saved.rows
        }
      }
      try {
        const rows = await client[name](accountKey)
        if (!rows.length) throw new LtaError(`LTA DataMall returned no ${name}`, 200)
        const at = now()
        sets.set(name, { rows, at })
        if (file) {
          await mkdir(cacheDir, { recursive: true })
          await writeFile(file + '.tmp', JSON.stringify({ at, rows }))
          await rename(file + '.tmp', file)
        }
        return rows
      } catch (error) {
        // Keep serving yesterday's copy if there is one.
        if (held) { sets.set(name, held); return held.rows }
        sets.delete(name)
        throw error
      }
    })()
    sets.set(name, { ...held, loading })
    return loading
  }
  return {
    stops: key => load('stops', key),
    routes: key => load('routes', key),
    services: key => load('services', key),
    /** What has loaded so far, without waiting. */
    peek: name => sets.get(name)?.rows ?? null,
  }
}
