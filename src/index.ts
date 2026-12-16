// Singapore bus arrivals on Haku widget SDK v3: the departures board (direction D, Platform focus, in docs/PLAN.md),
// refined 17 Dec 2026: a "Next bus" label, segment meters for how crowded each bus is, the bus after as a bare number,
// and icons in place of words (loop, last bus, no estimate, not in operation).
// The runtime module in runtime/ reports the capability in capability.ts. Build the release files with `npm run build`.
import {
  fitList, frame, icon, input, level, marquee, modify, paint, preview, rect, rule, scene, stack, text, value, when, widget,
} from '@haku/sdk/v3'
import type { V3Node, V3Predicate, V3Ref } from '@haku/sdk/v3'
import { arrivals } from './capability.ts'

const a = input('arrivals', arrivals.name)
type Service = Readonly<Record<string, V3Ref>>
const first: Service = new Proxy({}, { get: (_, name) => a.field(`first.${String(name)}`) })
const is = (field: V3Ref, equals: string | boolean): V3Predicate => ({ field, equals })
const ok = (s: Service) => is(s.status, 'ok')
const notOk = (s: Service): V3Predicate => ({ field: s.status, equals: 'ok', not: true })
const type = (size: number, weight: 'regular' | 'medium' | 'bold' = 'regular') => ({ size, weight })
const loads = ['seats', 'standing', 'full'] as const
const loadNames = { seats: 'Seats available', standing: 'Standing available', full: 'Limited standing' } as const
const column = (gap: number, ...children: V3Node[]) => stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap, fill: true }, ...children)
const grow = (...children: V3Node[]) => stack({ axis: 'horizontal', align: 'center', gap: 0, fill: true }, ...children)

/**
 * How crowded the bus is, as three segments: one lit for seats, two for standing, three for limited standing, in LTA's
 * colours, the rest in the track colour.
 */
function meter(s: Service, height: number): V3Node[] {
  return loads.map((load, index) => {
    const lit = index + 1
    const bar = Math.round(height * 0.5 * 10) / 10, gap = Math.max(1.5, height * 0.22)
    const width = Math.round((bar * 3 + gap * 2) * 10) / 10
    const marks = [0, 1, 2].map(i => rect(i * (bar + gap), 0, bar, height, i < lit ? load : 'track', bar / 2))
    return when(modify(scene([width, height], marks, { equivalent: loadNames[load] }), frame({ width, height })), ok(s), is(s.load, load))
  })
}

/** Minutes to the next bus, rounded down, Arr under a minute, with a small "min". Faded from the timetable. */
function minutes(s: Service, size: number, weight: 'regular' | 'medium' = 'medium'): V3Node[] {
  const shown = (ink: 'primary' | 'tertiary') => value(s.next, {
    format: 'minutes', words: { zero: 'Arr' }, unit: 'min', unitStyle: 'compact', fallback: '—', level: ink,
    typography: type(size, weight), unitTypography: { size: Math.max(10, Math.round(size * 0.55)), weight: 'regular' },
  })
  return [when(shown('primary'), ok(s), is(s.nextLive, true)), when(shown('tertiary'), ok(s), is(s.nextLive, false))]
}

/**
 * The bus after: in the rows the number alone, no "min"; under the hero, where there is room, with a small "min".
 * Faded from the timetable; a dash when there is none.
 */
function then(s: Service, size: number, unit = false): V3Node[] {
  const shown = (live: boolean) => value(s.then, {
    format: 'minutes', words: { zero: 'Arr' }, fallback: '—', level: live ? 'secondary' : 'tertiary', typography: type(size),
    ...(unit ? { unit: 'min', unitStyle: 'compact' as const, unitTypography: { size: 10, weight: 'regular' as const } } : {}),
  })
  return [when(shown(true), ok(s), is(s.thenLive, true)), when(shown(false), ok(s), is(s.thenLive, false))]
}

/** Why there is no time, as an icon: an hourglass while the service runs with no estimate, a stop sign outside its hours. */
const noTime = (s: Service, size: number): V3Node[] => [
  when(level(icon('hourglass_empty', 'No estimate available', size), 'tertiary'), is(s.status, 'noEstimate')),
  when(level(icon('block', 'Not in operation', size), 'tertiary'), is(s.status, 'notInOperation')),
]

function serviceNo(s: Service, size: number, width?: number): V3Node[] {
  const number = () => {
    const node = text(s.no, 'name', { ...type(size, 'bold'), numerals: 'tabular', lines: 1 })
    return width ? modify(node, frame({ width })) : node
  }
  return [when(paint(number(), 'service'), ok(s)), when(level(number(), 'tertiary'), notOk(s))]
}

/** Where the bus goes. A loop service gets a loop icon in place of the word "Loop". */
function destination(s: Service, size: number): V3Node[] {
  // A destination too long for its box loops like iOS rather than cutting off.
  const words = (dim: boolean) => {
    const node = marquee(text(s.destination, 'body', { ...type(size), lines: 1, numerals: 'proportional' }))
    return dim ? level(node, 'tertiary') : node
  }
  const loop = (dim: boolean) => stack({ axis: 'horizontal', align: 'center', gap: 4 },
    level(icon('repeat', 'Loop', Math.round(size * 1.05)), dim ? 'tertiary' : 'secondary'), words(dim))
  return [
    when(words(false), ok(s), is(s.loop, false)), when(loop(false), ok(s), is(s.loop, true)),
    when(words(true), notOk(s), is(s.loop, false)), when(loop(true), notOk(s), is(s.loop, true)),
  ]
}

function row(s: Service, options: { then?: boolean; short?: boolean; size?: number } = {}): V3Node {
  const size = options.size ?? 13
  // Minutes sit right-aligned in a fixed column, so every row's meter lines up whatever the number's width.
  const time = stack({ axis: 'horizontal', align: 'center', gap: 5 },
    ...meter(s, 9),
    modify(stack({ axis: 'horizontal', justify: 'end', align: 'center', gap: 0, fill: true }, ...minutes(s, size), ...noTime(s, size + 1)), frame({ width: 40 })))
  return stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 8, fill: true },
    ...serviceNo(s, size, 30),
    ...(options.short ? [] : [grow(...destination(s, size))]),
    time,
    ...(options.then ? [modify(stack({ axis: 'horizontal', justify: 'end', align: 'baseline', gap: 0, fill: true }, ...then(s, size)), frame({ width: 24 }))] : []),
  )
}

const board = (options: { then?: boolean; short?: boolean } = {}) => fitList(a.field('later'), {
  limit: 12,
  row: item => column(0, row(item, options)),
  remainderNoun: { one: 'service', other: 'services' },
  empty: level(text('No other services', 'label', type(13)), 'tertiary'),
})

/** "NEXT BUS", the caption over the hero (or at the end of the header line where height is short). */
const nextLabel = level(text('Next bus', 'caption', { size: 11, transform: 'uppercase', tracking: 'wide', weight: 'medium' }), 'tertiary')
const header = (end: 'code' | 'label' | 'none' = 'code'): V3Node => stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 6 },
  level(text(a.field('stop.name'), 'label', { ...type(13, 'medium'), lines: 1, numerals: 'proportional' }), 'secondary'),
  ...(end === 'code' ? [level(text(a.field('stop.code'), 'label', { ...type(13), numerals: 'tabular' }), 'tertiary')] : end === 'label' ? [nextLabel] : []))


function hero(size: 'wide' | 'square', deck = false, labelled = true): V3Node {
  const s = first
  const block = (gap: number, ...children: V3Node[]) => stack({ axis: 'vertical', align: 'stretch', gap }, ...children)
  if (size === 'square') {
    return block(2,
      stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 6, fill: true },
        ...serviceNo(s, 24), ...minutes(s, 24, 'regular'), ...noTime(s, 20)),
      stack({ axis: 'horizontal', align: 'center', gap: 6 }, grow(...destination(s, 13)), ...meter(s, 10)),
    )
  }
  const quiet = (words: V3Ref | string) => level(text(words, 'label', { ...type(11), lines: 1, numerals: 'proportional' }), 'secondary')
  // Load, deck and last bus right under the destination; a bigger number spans both lines, the minutes and the bus
  // after stack on the right.
  const details = stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 7 },
    ...meter(s, 11),
    ...(deck ? [when(quiet(s.deck), ok(s), { field: s.deck, present: true })] : []),
    when(stack({ axis: 'horizontal', align: 'center', gap: 3 },
      level(icon('bedtime', 'Last bus', 13), 'secondary'), quiet('Last bus')), ok(s), is(s.lastBus, true)),
  )
  const after = when(stack({ axis: 'horizontal', align: 'center', gap: 2 },
    level(icon('arrow_forward', 'Then', 14), 'secondary'), ...then(s, 13, true)), ok(s), is(s.lastBus, false), { field: s.then, present: true })
  return block(1,
    ...(labelled ? [nextLabel] : []),
    stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 10, fill: true },
      ...serviceNo(s, 40),
      grow(stack({ axis: 'vertical', align: 'start', justify: 'center', gap: 4 }, ...destination(s, 16), details)),
      stack({ axis: 'vertical', align: 'end', justify: 'center', gap: 1 }, ...minutes(s, 32, 'regular'), ...noTime(s, 28), after)),
  )
}

/** 2×1: the next two services as a tiny board, centred in the tile: number, load and minutes. A destination wouldn't fit. */
const compact = stack({ axis: 'vertical', align: 'stretch', justify: 'center', gap: 4, fill: true },
  // In a plain column, so the row keeps its own height and the pair can centre.
  stack({ axis: 'vertical', align: 'stretch', gap: 0 }, row(first, { short: true })),
  stack({ axis: 'vertical', align: 'stretch', gap: 0 },
    fitList(a.field('later'), { limit: 1, remainder: false, row: item => column(0, row(item, { short: true })) })))

const base = widget('satorusaka.sgbus.arrivals', '2.1.0', 'Bus arrivals', [a], {
  '2x1': { root: compact, padding: 'tight' },
  '2x2': column(8, header('none'), hero('square'), rule(), board({ short: true })),
  '4x2': column(6, header('label'), hero('wide', false, false), rule(), board({ then: true })),
  '4x4': column(8, header(), hero('wide'), rule(), board({ then: true })),
  '6x3': column(8, header(), hero('wide', true), rule(), board({ then: true })),
}, {}, {
  service: { light: '#13703d', dark: '#57d38c' },
  seats: { light: '#1f9d55', dark: '#4cd97b' },
  standing: { light: '#c98a00', dark: '#f5b83d' },
  full: { light: '#d1372c', dark: '#ff6b5e' },
})

export default preview(base, { reports: { arrivals: sample() } })

/** Made-up sample data for the catalog, the preview and the loading skeleton: not real LTA data. */
function sample() {
  const moment = Date.parse('2026-12-12T10:09:30Z')
  const at = (minutes: number) => new Date(moment + minutes * 60_000 + 20_000).toISOString()
  const s = (no: string, destination: string, next: number | null, then: number | null, more: Record<string, unknown> = {}) => ({
    no, destination, loop: false, status: next === null ? 'noEstimate' : 'ok', next: next === null ? null : at(next), nextLive: true,
    load: next === null ? null : 'seats', deck: next === null ? null : 'Single deck', then: then === null ? null : at(then),
    thenLive: true, lastBus: false, ...more,
  })
  const [hero, ...later] = [
    s('858', 'Changi Airport', 0, 9, { deck: 'Double deck' }),
    s('969', 'Woodlands Int', 2, 14, { load: 'standing' }),
    s('811', 'Yishun Ave 6', 4, 12, { loop: true }),
    s('85', 'Punggol Temp Int', 6, 18, { load: 'full' }),
    s('857', 'Bt Merah Int', 7, 21, { load: 'standing', thenLive: false }),
    s('171', 'Bt Batok Int', 11, 25),
    s('39', 'Pasir Ris Int', 13, null, { load: 'standing', nextLive: false }),
    s('812', 'Yishun Ave 2', 17, 32, { loop: true, thenLive: false }),
    s('853', 'Bishan Int', 19, 31),
    s('860', 'Yishun Int', null, null),
    s('804', 'Yishun Ave 4', null, null, { loop: true, status: 'notInOperation' }),
  ]
  return { stop: { code: '59073', name: 'Opp Yishun Stn', road: 'Yishun Ave 2' }, first: hero, later, updatedAt: new Date(moment).toISOString() }
}
