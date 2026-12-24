// Turns LTA DataMall's TrainServiceAlerts into the two train reports: every line at a glance, and one line with its map.
// Pure functions, so tests can feed them the scenarios in the API guide (v6.11, Annex C).
//
// Two sources, and they don't overlap neatly. A disruption lists its stations (`AffectedSegments`), but how long it adds
// and why is only in a sentence (`Message`). A minor delay is only a sentence. So the sentence is parsed, and shown as it
// is whenever the parsing finds less than a stretch and a time.
import { aliases, drawn, lineByCode, lines, markAt, maxDrawn, ride, tintOf, track } from './lines.ts'
import type { Line } from './lines.ts'

export type Status = 'ok' | 'notice' | 'delay' | 'down'
type Segment = { Line?: string; Direction?: string; Stations?: string; FreePublicBus?: string; FreeMRTShuttle?: string }
type Message = { Content?: string; CreatedDate?: string }
export type Alerts = { value?: { Status?: number; AffectedSegments?: Segment[]; Message?: Message[] } }

const day = 24 * 60 * 60 * 1000
const tidy = (text: unknown, max = 64) => String(text ?? '').replace(/[\p{Cc}\p{Cs}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
const words: Record<Status, string> = { ok: 'Normal', notice: 'Notice', delay: 'Delay', down: 'Disruption' }

/** What is wrong with one line. `line` is null for an advisory that names no line. */
type Trouble = {
  line: Line | null; status: Status; big: string; unit: string | null; minutes: number
  hit: string[]; from: string | null; to: string | null; both: boolean; stretch: string | null; towards: string | null
  cause: string | null; since: string | null; bus: boolean; shuttle: boolean; message: string | null
}

/** LTA's times are Singapore time with no offset: "2017-12-11 17:11:27". */
function instant(created: unknown): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec(String(created ?? ''))
  const at = match ? Date.parse(`${match[1]}T${match[2]}+08:00`) : NaN
  return Number.isFinite(at) ? new Date(at).toISOString() : null
}

const lineNames: [RegExp, string][] = [
  [/north[\s–-]*south line/i, 'NSL'], [/east[\s–-]*west line/i, 'EWL'], [/north[\s–-]*east line/i, 'NEL'], [/circle line/i, 'CCL'], [/downtown line/i, 'DTL'],
  [/thomson[\s–-]*east coast line/i, 'TEL'], [/bukit panjang lrt/i, 'BPL'], [/seng\s?kang (west |east )?lrt/i, 'SKL'], [/punggol (west |east )?lrt/i, 'PGL'],
]
const knownCode = [...lines.map(line => line.code), ...Object.keys(aliases)].join('|')

type Sentence = { line: string | null; code: string | null; text: string; since: string | null }
/**
 * One message can carry several lines: "1811hrs: EWL - Additional… 1811hrs: NSL - No train service…". Each part belongs to
 * the line whose code starts it, or that it names in full; a part with neither belongs to no line.
 */
function sentences(message: Message): Sentence[] {
  const since = instant(message.CreatedDate)
  const text = tidy(message.Content, 2000)
  const starts = [...text.matchAll(new RegExp(`(?:\\b\\d{3,4}\\s?hrs?\\s*[:\\-–]?\\s*)(?:[\\[(]?\\b(${knownCode})\\b[\\])]?\\s*[:\\-–]?\\s*)?|(?:^|(?<=[.;]\\s))[\\[(]?\\b(${knownCode})\\b[\\])]?\\s*[:\\-–]\\s*`, 'g'))]
  const parts: { code: string | null; text: string }[] = starts.length ? starts.map((start, i) => ({ code: start[1] ?? start[2] ?? null, text: text.slice(start.index + start[0].length, starts[i + 1]?.index).trim() })) : []
  const lead = starts.length ? text.slice(0, starts[0]!.index).trim() : text
  if (lead) parts.unshift({ code: null, text: lead })
  return parts.filter(part => part.text).map(part => {
    const code = part.code ?? lineNames.find(([name]) => name.test(part.text))?.[1] ?? null
    return { line: code ? aliases[code] ?? code : null, code, text: part.text, since }
  })
}

const over = /\b(resum|recover|restored|back to normal|normal(ly)? (train )?service|(has|have) ceased|running normally)/i
const stopped = /\bno (train )?service|service (is |has been |are )?(unavailable|suspended|not available)|not running|suspended/i
const slower = /delay|additional|longer|slower|extra|travell?ing time|travel time|fault/i

/** The station a sentence means by a name, on this line. */
function stationNamed(line: Line, name: string): string | null {
  const wanted = plain(name).replace(/(mrt|lrt)?stations?$/, '').replace(/(mrt|lrt)$/, '')
  return wanted ? line.stations.find(station => plain(station.name) === wanted || plain(station.code) === wanted)?.code ?? null : null
}
const nameOf = (line: Line, code: string | null) => line.stations.find(station => station.code === code)?.name ?? null

/** The stations from one to another along the line, the shorter way round a loop. */
export function between(line: Line, from: string, to: string): string[] {
  const back = new Map<string, string | null>([[from, null]])
  const queue = [from]
  while (queue.length && !back.has(to)) {
    const here = queue.shift()!
    for (const [a, b] of line.edges) {
      const next = a === here ? b : b === here ? a : null
      if (next && !back.has(next)) { back.set(next, here); queue.push(next) }
    }
  }
  const path: string[] = []
  for (let at: string | null | undefined = back.has(to) ? to : null; at; at = back.get(at)) path.unshift(at)
  return path
}

/** Which loop of an LRT with two a trouble covers whole, if it does. */
function wholeLoop(line: Line, hit: Set<string>): string | null {
  const [west, east] = line.code === 'SKL' ? ['SW', 'SE'] : line.code === 'PGL' ? ['PW', 'PE'] : []
  if (!west || !east) return null
  const all = (prefix: string) => line.stations.filter(station => station.code.startsWith(prefix)).every(station => hit.has(station.code))
  const any = (prefix: string) => [...hit].some(code => code.startsWith(prefix))
  return all(west) && !any(east) ? 'West Loop' : all(east) && !any(west) ? 'East Loop' : null
}

/** "between A and B stations", "from A to B", or a loop by its own code or name. */
function stretchIn(line: Line, sentence: Sentence): string[] {
  const loop: 'W' | 'E' | null = /west loop/i.test(sentence.text) || /^[SP]WL$/.test(sentence.code ?? '') ? 'W' : /east loop/i.test(sentence.text) || /^[SP]EL$/.test(sentence.code ?? '') ? 'E' : null
  if (loop && (line.code === 'SKL' || line.code === 'PGL')) {
    const prefix = line.code[0]! + loop
    return line.stations.map(station => station.code).filter(code => !/\d/.test(code) || code.startsWith(prefix))
  }
  // Every "between A and B" / "from A to B" until one names two stations of this line.
  for (const match of sentence.text.matchAll(/\b(?:between|from|btw)\s+(.+?)\s+(?:and|to)\s+(.+?)(?=\s+(?:mrt|lrt)?\s*stations?\b|\s+(?:towards?|due|in both|because|and|with|will)\b|[.,;(]|$)/gi)) {
    const from = stationNamed(line, match[1]!), to = stationNamed(line, match[2]!)
    if (from && to && from !== to) return between(line, from, to)
  }
  return []
}

/** A segment's stations, in LTA's order. A segment is one stretch, so a station its list skips (one opened since) is in. */
const listed = (line: Line, codes: unknown): string[] => {
  const known = new Set(line.stations.map(station => station.code))
  const list = [...new Set(String(codes ?? '').split(/[\s,;|]+/).filter(code => known.has(code)))]
  const path = list.length > 1 ? between(line, list[0]!, list.at(-1)!) : []
  return list.every(code => path.includes(code)) ? path : list
}

function trouble(line: Line, segments: Segment[], sentence: Sentence | undefined): Trouble | null {
  const affected = segments.filter(segment => String(segment.Stations ?? '').trim())
  // Free buses can outlast a disruption: LTA then keeps the line with no stations, while its last sentence is still old.
  if (!affected.length && segments.length) return null
  if (!affected.length && (!sentence || over.test(sentence.text))) return null
  const text = sentence && !over.test(sentence.text) ? sentence.text : ''

  let hit = [...new Set(affected.flatMap(segment => listed(line, segment.Stations)))]
  if (!hit.length && sentence && text) hit = stretchIn(line, sentence)
  const first = affected.length ? listed(line, affected[0]!.Stations) : hit
  let from: string | null = first[0] ?? null, to: string | null = first.length > 1 ? first.at(-1)! : null

  const minutes = Number(/(\d{1,3})\s*-?\s*min/i.exec(text)?.[1] ?? 0)
  const status: Status = affected.length || stopped.test(text) ? 'down' : slower.test(text) ? 'delay' : 'notice'
  const big = stopped.test(text) ? 'No service' : minutes ? `+${minutes}` : status === 'down' ? 'Disrupted' : status === 'delay' ? 'Delayed' : 'Notice'

  const direction = String(affected[0]?.Direction ?? '').trim()
  const heading = /\btowards?\s+(.+?)(?=\s+(?:mrt|lrt)?\s*stations?\b|\s+(?:due|because)\b|[.,;(]|$)/i.exec(text)?.[1] ?? ''
  const goal = /^both/i.test(direction) || /both direction/i.test(text) ? null : stationNamed(line, direction) ?? stationNamed(line, heading)
  // Read a one-way stretch in the direction the trains go.
  if (goal && from && to && between(line, from, goal).length < between(line, to, goal).length) [from, to] = [to, from]

  const set = new Set(hit)
  const loop = wholeLoop(line, set)
  const all = hit.length === line.stations.length
  if (loop || all) { from = null; to = null }
  const [a, b] = [nameOf(line, from), nameOf(line, to)]
  const cause = /\bdue to (?:an? |the )?(.+?)(?=\s+(?:at|on|near|between)\b|[.,;(]|$)/i.exec(text)?.[1]
  const offered = (value: unknown, words: RegExp) => String(value ?? '').trim() !== '' || words.test(text)
  return {
    line, status, big, unit: big.startsWith('+') ? 'min' : null, minutes, hit, from: a, to: b, both: !goal,
    stretch: loop ?? (all ? 'Whole line' : a && b ? `${a} ${goal ? '→' : '↔'} ${b}` : a), towards: nameOf(line, goal),
    cause: cause ? tidy(cause, 60) : null, since: sentence?.since ?? null,
    bus: segments.some(segment => offered(segment.FreePublicBus, /free (public )?(bus rides?|bus services?|buses|boarding)/i)) || (!segments.length && /free (public )?(bus rides?|bus services?|buses|boarding)/i.test(text)),
    shuttle: segments.some(segment => offered(segment.FreeMRTShuttle, /shuttle/i)) || (!segments.length && /shuttle/i.test(text)),
    message: text ? tidy(text, 400) : null,
  }
}

const rank: Record<Status, number> = { down: 3, delay: 2, notice: 1, ok: 0 }

/** Every line's trouble, worst first: no service, then disruptions and delays by the time they add. */
export function readAlerts(alerts: Alerts, now: Date): Trouble[] {
  const value = alerts?.value
  if (!value || typeof value !== 'object') throw new Error('LTA DataMall sent no train service alerts')
  const segments = Array.isArray(value.AffectedSegments) ? value.AffectedSegments : []
  const messages = (Array.isArray(value.Message) ? value.Message : [])
    .map(message => ({ message, at: Date.parse(instant(message?.CreatedDate) ?? '') }))
    .filter(({ at }) => !(now.getTime() - at > day))
    .sort((a, b) => (Number.isFinite(b.at) ? b.at : 0) - (Number.isFinite(a.at) ? a.at : 0))
  // Newest first, so a line's first sentence is its latest. "All train service resume" ends everything before it.
  const latest = new Map<string, Sentence>()
  let general: Sentence | undefined
  for (const [index, { message }] of messages.entries()) {
    const parts = sentences(message)
    const cleared = parts.some(part => !part.line && over.test(part.text))
    for (const part of parts) {
      if (part.line) { if (!latest.has(part.line)) latest.set(part.line, part) }
      else if (index === 0 && !cleared && !parts.some(other => other.line)) general = part
    }
    if (cleared) break
  }
  const segmentsOf = (line: Line) => segments.filter(segment => (aliases[segment?.Line ?? ''] ?? segment?.Line) === line.code)
  const found = lines.flatMap(line => trouble(line, segmentsOf(line), latest.get(line.code)) ?? [])
  if (!found.length && general) {
    const status: Status = Number(value.Status) === 2 || stopped.test(general.text) ? 'down' : slower.test(general.text) ? 'delay' : 'notice'
    found.push({
      line: null, status, big: status === 'down' ? 'Disrupted' : status === 'delay' ? 'Delayed' : 'Notice', unit: null, minutes: 0, hit: [], from: null, to: null, both: true,
      stretch: null, towards: null, cause: null, since: general.since, bus: false, shuttle: false, message: tidy(general.text, 400),
    })
  }
  const weight = (t: Trouble) => rank[t.status] * 10_000 + (t.big === 'No service' ? 1000 : t.minutes)
  return found.sort((a, b) => weight(b) - weight(a))
}

const short = (t: Trouble) => t.unit ? `${t.big} ${t.unit}` : t.big

/** The satorusaka.sgbus.trains.v1 report: all nine lines, and the worst alert. */
export function trainsReport(troubles: Trouble[], now: Date) {
  const by = new Map(troubles.map(t => [t.line?.code, t]))
  const all = lines.map(line => {
    const t = by.get(line.code)
    return { code: line.code, name: line.name, status: t?.status ?? 'ok', short: t ? short(t) : 'Normal', detail: t?.stretch ?? null }
  })
  const [worst, ...rest] = troubles
  return {
    state: worst?.status ?? 'ok', count: troubles.length, more: rest.length ? `+${rest.length} line${rest.length > 1 ? 's' : ''}` : null, lines: all,
    others: rest.flatMap(t => t.line ? [{ code: t.line.code, name: t.line.name, status: t.status, short: short(t), detail: t.stretch ?? t.line.name }] : []),
    alert: worst ? {
      code: worst.line?.code ?? null, name: worst.line?.name ?? 'Train service', status: worst.status, big: worst.big, unit: worst.unit, short: short(worst),
      stretch: worst.stretch, towards: worst.towards, cause: worst.cause, since: worst.since, bus: worst.bus, shuttle: worst.shuttle, message: worst.message,
    } : null,
    updatedAt: now.toISOString(),
  }
}

/** Whether another line stops here too. */
const changes = (line: Line, code: string) => lines.some(other => other !== line && other.stations.some(({ name }) => name === nameOf(line, code)))

/** One line of the station list: a station, or stations folded into one ("8 more affected"). Track above and below, and
 * the station's mark, are 0 none, 1 plain, 2 affected; `fork`, `branchUp`, `branchDown` and `branchDot` are the Changi branch's. */
type Row = { name: string; code: string | null; tone: 'normal' | 'affected' | 'quiet' | 'fold'; up: number; down: number; dot: number; fork: number; branchUp: number; branchDown: number; branchDot: number }
/** Rows in the station list, and in the taller one. */
export const listRows = 8, tallRows = 14

/**
 * The stations that matter in at most `max` rows: the ends of the affected stretches, then their neighbours; with no
 * trouble, the line's ends and main interchanges. The rest fold into counts. The taller list goes on to open the
 * longest folds, at an interchange where there is one.
 */
export function stationRows(line: Line, hit: Set<string>, reverse = false, max = listRows): Row[] {
  const tall = max > listRows
  const branch = line.stations.some(station => station.code.startsWith('CG') && hit.has(station.code))
  let order = ride(line)
  if (branch) order.splice(order.indexOf('EW4') + 1, 0, 'CG1', 'CG2')
  else if (reverse) order = order.reverse()
  const bad = order.map(code => hit.has(code))
  const onBranch = (i: number) => order[i]!.startsWith('CG')

  type Item = { at: number } | { from: number; to: number }
  const layout = (shown: Set<number>): Item[] => {
    const items: Item[] = []
    for (let i = 0; i < order.length; i++) {
      if (shown.has(i)) { items.push({ at: i }); continue }
      const from = i
      while (i + 1 < order.length && !shown.has(i + 1)) i++
      // A single hidden station takes the row its count would.
      items.push(from === i ? { at: i } : { from, to: i })
    }
    return items
  }
  const spans: [number, number][] = []
  bad.forEach((on, i) => { if (on) { if (bad[i - 1]) spans.at(-1)![1] = i; else spans.push([i, i]) } })
  spans.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))
  const wanted: number[] = []
  if (branch) wanted.push(...['EW4', 'CG1', 'CG2'].map(code => order.indexOf(code)))
  for (const [a, b] of spans) wanted.push(a, b)
  for (const [a, b] of spans) for (let step = 1; step < (tall ? 4 : 6); step++) for (const i of [a + step, b - step]) if (i > a && i < b) wanted.push(i)
  if (spans.length) for (let step = 1; step < 8; step++) for (const [a, b] of spans) wanted.push(a - step, b + step)
  else wanted.push(0, order.length - 1, ...line.key.map(code => order.indexOf(code)))
  const shown = new Set<number>()
  /** Shows a station if the list still fits. */
  const show = (i: number) => {
    if (i < 0 || i >= order.length || shown.has(i)) return false
    shown.add(i)
    if (layout(shown).length <= max) return true
    shown.delete(i)
    return false
  }
  wanted.forEach(show)
  /** The longest fold's best station: the interchange nearest its middle, or the middle. */
  const next = () => {
    const folds = layout(shown).flatMap(item => 'at' in item ? [] : [item]).sort((a, b) => (b.to - b.from) - (a.to - a.from))
    if (!folds[0]) return -1
    const { from, to } = folds[0], middle = (from + to) / 2
    const inside = order.map((_, i) => i).slice(from, to + 1).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))
    return inside.find(i => changes(line, order[i]!)) ?? inside[0]!
  }
  if (tall) while (show(next())) { /* until the list is full */ }

  const name = (i: number) => nameOf(line, order[i]!)!
  /** The affected main track between two neighbours; the branch doesn't break it. */
  const main = order.map((_, i) => i).filter(i => !onBranch(i))
  const joined = (i: number, step: 1 | -1) => {
    const next = main[main.indexOf(i) + step]
    return next === undefined ? 0 : bad[i] && bad[next] ? 2 : 1
  }
  const items = layout(shown)
  return items.map((item, index): Row => {
    const none = { fork: 0, branchUp: 0, branchDown: 0, branchDot: 0 }
    if ('at' in item) {
      const i = item.at, tone = bad[i] ? 'affected' : spans.length ? 'quiet' : 'normal'
      if (onBranch(i)) {
        const before = main.findLast(m => m < i)!, through = joined(before, 1), last = !order[i + 1] || !onBranch(i + 1)
        const from = order[i] === 'CG1' ? order.indexOf('EW4') : i - 1
        return {
          name: name(i), code: order[i]!, tone, up: through, down: through, dot: 0, fork: 0,
          branchUp: bad[i] && bad[from] ? 2 : 1, branchDown: last ? 0 : bad[i] && bad[i + 1] ? 2 : 1, branchDot: bad[i] ? 2 : 1,
        }
      }
      return {
        ...none, name: name(i), code: order[i]!, tone, up: joined(i, -1), down: joined(i, 1), dot: bad[i] ? 2 : 1,
        ...(branch && order[i] === 'EW4' ? { fork: bad[i] && bad[i + 1] ? 2 : 1 } : {}),
      }
    }
    const count = item.to - item.from + 1, some = bad.slice(item.from, item.to + 1)
    const on = some.every(Boolean)
    const words = on ? `${count} more affected` : index === 0 && spans.length ? `${count} to ${name(0)}` : index === items.length - 1 && spans.length ? `${count} to ${name(order.length - 1)}` : `${count} stations`
    // Two far-apart stretches can leave affected stations inside a fold.
    return { ...none, name: !on && some.some(Boolean) ? `${words} · more affected` : words, code: null, tone: 'fold', up: on ? 2 : 1, down: on ? 2 : 1, dot: 0 }
  })
}

/** Runs of affected stations on a straight line's track, longest first: positions 0 to the last station. */
function runs(line: Line, hit: Set<string>): [number, number][] {
  const found: [number, number][] = []
  track(line).forEach((code, i) => {
    if (!hit.has(code)) return
    const last = found.at(-1)
    if (last && last[1] === i - 1) last[1] = i
    else found.push([i, i])
  })
  return found.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))
}

/** The satorusaka.sgbus.train-line.v1 report: one line, and what its map needs. */
export function lineReport(code: string, troubles: Trouble[], now: Date) {
  const line = lineByCode(code)
  if (!line) return null
  const t = troubles.find(entry => entry.line === line)
  const hit = new Set(t?.hit ?? [])
  const ends = new Set(line.stations.filter(station => station.name === t?.from || station.name === t?.to).map(station => station.code))
  const { stations, edges } = drawn(line)
  const marks: Record<string, Record<string, number>> = {}
  for (let i = 0; i < maxDrawn; i++) {
    const at = stations[i], edge = edges[i]
    const put = (kind: 's' | 'e', value: number) => { const [group, key] = markAt(kind, i); (marks[group] ??= {})[key] = value }
    put('s', !at || !hit.has(at) ? 0 : ends.has(at) ? 1.2 : 1)
    put('e', edge && hit.has(edge[0]) && hit.has(edge[1]) ? 1 : 0)
  }
  const [a = [-1, -1], b = [-1, -1]] = line.shape === 'straight' ? runs(line, hit) : []
  const main = track(line), count = hit.size - 2
  const order = (name: string | null | undefined) => main.indexOf(line.stations.find(station => station.name === name)?.code ?? '')
  const reverse = order(t?.from) > order(t?.to) && order(t?.to) >= 0
  return {
    code, name: line.name, status: t?.status ?? 'ok', word: words[t?.status ?? 'ok'], short: t ? short(t) : 'Normal',
    from: t?.from ?? null, to: t?.to ? `${t.both ? '↔' : '→'} ${t.to}` : null, toName: t?.to ?? null, stretch: t?.stretch ?? null,
    between: t?.from && t.to ? count > 0 ? `${count} stop${count > 1 ? 's' : ''} between` : 'No stops between' : hit.size ? `${hit.size} station${hit.size > 1 ? 's' : ''}` : null,
    since: t?.since ?? null, bus: t?.bus ?? false, shuttle: t?.shuttle ?? false, message: t ? t.message ?? 'LTA gave no details' : null,
    loop: line.shape === 'loop', stations: `${line.stations.length} stations`, first: nameOf(line, main[0]!)!, last: nameOf(line, main.at(-1)!)!, located: hit.size > 0,
    spans: { a0: a[0], a1: a[1], b0: b[0], b1: b[1] }, marks, tint: tintOf(line), rows: line.shape === 'loop' ? [] : stationRows(line, hit, reverse), tallRows: stationRows(line, hit, reverse, tallRows),
    updatedAt: now.toISOString(),
  }
}
