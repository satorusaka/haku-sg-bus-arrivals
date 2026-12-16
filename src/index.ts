// Singapore bus arrivals on Haku widget SDK v3: the departures board (direction D, Platform focus, in docs/PLAN.md).
// The runtime module in runtime/ reports the capability in capability.ts. Build the release files with `npm run build`.
import {
  circle, fitList, frame, input, level, modify, paint, preview, rule, scene, stack, text, value, when, widget,
} from '@haku/sdk/v3'
import type { V3Node, V3Predicate, V3Ref } from '@haku/sdk/v3'
import { arrivals } from './capability.ts'

const a = input('arrivals', arrivals.name)
type Service = Readonly<Record<string, V3Ref>>
/** The hero's fields, read like a list row's. */
const first: Service = new Proxy({}, { get: (_, name) => a.field(`first.${String(name)}`) })

const is = (field: V3Ref, equals: string | boolean): V3Predicate => ({ field, equals })
const ok = (s: Service) => is(s.status, 'ok')
const live = (s: Service, field = s.nextLive) => is(field, true)
const notLive = (s: Service, field = s.nextLive) => is(field, false)
const type = (size: number, weight: 'regular' | 'medium' | 'semibold' | 'bold' = 'regular') => ({ size, weight })

/**
 * Minutes as LTA asks: rounded down, and under a minute reads Arr, with a small "min". Faded when the time comes from
 * the timetable rather than the bus's GPS.
 */
function minutes(s: Service, size: number, options: { weight?: 'regular' | 'medium'; at?: V3Ref; live?: V3Ref; level?: 'primary' | 'secondary' } = {}): V3Node[] {
  const { weight = 'medium', at = s.next, live: liveField = s.nextLive, level: ink = 'primary' } = options
  const shown = (ink: 'primary' | 'secondary' | 'tertiary') => value(at, {
    format: 'minutes', words: { zero: 'Arr' }, unit: 'min', unitStyle: 'compact', fallback: '—', level: ink,
    typography: type(size, weight), unitTypography: { size: Math.max(10, Math.round(size * 0.55)), weight: 'regular' },
  })
  return [
    when(shown(ink), ok(s), live(s, liveField)),
    when(shown('tertiary'), ok(s), notLive(s, liveField)),
  ]
}

/** Why a service shows no time. Outside its hours it reads as a long dash; LTA's wording is "Not In Operation". */
const noTime = (s: Service, short: boolean, size = 13): V3Node[] => [
  when(level(text(short ? 'No est.' : 'No estimate', 'label', type(size)), 'tertiary'), is(s.status, 'noEstimate')),
  when(level(text('—', 'label', type(size)), 'tertiary'), is(s.status, 'notInOperation')),
]

/** A small lit dot in LTA's load colours: green seats, amber standing, red limited standing. */
const loadDot = (s: Service, size = 7): V3Node[] => (['seats', 'standing', 'full'] as const).map(load =>
  when(modify(scene([size, size], [circle([size / 2, size / 2], size / 2, load)], { equivalent: loadNames[load] }), frame({ width: size, height: size })), ok(s), is(s.load, load)))
const loadNames = { seats: 'Seats available', standing: 'Standing available', full: 'Limited standing' } as const

const notOk = (s: Service): V3Predicate => ({ field: s.status, equals: 'ok', not: true })

/** The service number in the board's green, grey when no bus is coming. A width makes a column, so destinations line up. */
function serviceNo(s: Service, size: number, width?: number): V3Node[] {
  const number = () => {
    const node = text(s.no, 'name', { ...type(size, 'bold'), numerals: 'tabular', lines: 1 })
    return width ? modify(node, frame({ width })) : node
  }
  return [when(paint(number(), 'service'), ok(s)), when(level(number(), 'tertiary'), notOk(s))]
}

/** Where the bus goes, with "Loop" before a loop service's turning point. Grey when no bus is coming. */
function destination(s: Service, size: number): V3Node[] {
  const words = (dim: boolean) => {
    const node = text(s.destination, 'body', { ...type(size), lines: 1, numerals: 'proportional' })
    return dim ? level(node, 'tertiary') : node
  }
  const loop = (dim: boolean) => stack({ axis: 'horizontal', align: 'baseline', gap: 4 },
    level(text('Loop', 'label', { ...type(size), numerals: 'proportional' }), dim ? 'tertiary' : 'secondary'), words(dim))
  return [
    when(words(false), ok(s), is(s.loop, false)),
    when(loop(false), ok(s), is(s.loop, true)),
    when(words(true), notOk(s), is(s.loop, false)),
    when(loop(true), notOk(s), is(s.loop, true)),
  ]
}

const column = (gap: number, ...children: V3Node[]) => stack({ axis: 'vertical', align: 'stretch', gap, fill: true }, ...children)
const grow = (...children: V3Node[]) => stack({ axis: 'horizontal', align: 'center', gap: 0, fill: true }, ...children)

/** The bus after, in a narrow right column, faded: a dash when there is none. */
const thenColumn = (s: Service): V3Node => modify(stack({ axis: 'horizontal', justify: 'end', align: 'baseline', gap: 0 },
  ...minutes(s, 13, { weight: 'regular', at: s.then, live: s.thenLive, level: 'secondary' }),
), frame({ width: 46 }))

/** One row of the board: number, destination, load and minutes, and the bus after when there is room. */
function row(s: Service, options: { then?: boolean; short?: boolean; size?: number } = {}): V3Node {
  const size = options.size ?? 13
  const time = stack({ axis: 'horizontal', align: 'center', gap: 5 }, ...loadDot(s, 6), ...minutes(s, size), ...noTime(s, true, size))
  return stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 8, fill: true },
    ...serviceNo(s, size, 30),
    ...(options.short ? [] : [grow(...destination(s, size))]),
    time,
    ...(options.then ? [thenColumn(s)] : []),
  )
}

/** Every service after the hero, as many as fit, then "3 more services". */
const board = (options: { then?: boolean; short?: boolean } = {}) => fitList(a.field('later'), {
  limit: 12,
  // A list row in a column of its own: the host gives a bare row in a list a tinted card, and the board has none.
  row: item => column(0, row(item, options)),
  remainderNoun: { one: 'service', other: 'services' },
  empty: level(text('No other services', 'label', type(13)), 'tertiary'),
})

/** Stop name and code. The display's own clock tells the time, so the board doesn't repeat it. */
const header = (code = true): V3Node => stack({ axis: 'horizontal', align: 'baseline', gap: 6 },
  level(text(a.field('stop.name'), 'label', { ...type(13, 'medium'), lines: 1, numerals: 'proportional' }), 'secondary'),
  ...(code ? [level(text(a.field('stop.code'), 'label', { ...type(13), numerals: 'tabular' }), 'tertiary')] : []))

/** The next bus, large: number, destination and minutes on one line, details under. */
function hero(size: 'wide' | 'square', deck = false): V3Node {
  const s = first
  if (size === 'square') {
    return stack({ axis: 'vertical', gap: 2, align: 'stretch' },
      stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 6, fill: true },
        ...serviceNo(s, 24), ...minutes(s, 24, { weight: 'regular' }), ...noTime(s, true)),
      stack({ axis: 'horizontal', align: 'center', gap: 5 }, grow(...destination(s, 13)), ...loadDot(s, 6)),
    )
  }
  const quiet = (words: V3Ref | string) => level(text(words, 'label', { ...type(11), lines: 1, numerals: 'proportional' }), 'secondary')
  const detail = stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 6 },
    ...(deck ? [when(quiet(s.deck), ok(s), { field: s.deck, present: true }), when(quiet('·'), ok(s), { field: s.deck, present: true }, { field: s.load, present: true })] : []),
    ...(['seats', 'standing', 'full'] as const).map(load => when(quiet(loadNames[load]), ok(s), is(s.load, load))),
    ...loadDot(s, 7),
    when(paint(text('Last bus', 'label', type(11, 'medium')), 'lastBus'), ok(s), is(s.lastBus, true)),
    when(stack({ axis: 'horizontal', align: 'baseline', gap: 3 },
      quiet('Then'),
      value(s.then, { format: 'minutes', words: { zero: 'Arr' }, unit: 'min', fallback: '—', level: 'secondary', typography: type(11) }),
    ), ok(s), is(s.lastBus, false), { field: s.then, present: true }),
  )
  return stack({ axis: 'vertical', gap: 2, align: 'stretch' },
    stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 10, fill: true },
      ...serviceNo(s, 32),
      grow(...destination(s, 16)),
      ...minutes(s, 32, { weight: 'regular' }),
      ...noTime(s, false, 16),
    ),
    detail,
  )
}


/** 2×1: the next two services as a tiny board: number, load and minutes. A destination wouldn't fit. */
const compact = column(4, row(first, { short: true }),
  fitList(a.field('later'), { limit: 1, remainder: false, row: item => column(0, row(item, { short: true })) }))

const base = widget('satorusaka.sgbus.arrivals', '2.0.0', 'Bus arrivals', [a], {
  '2x1': { root: compact, padding: 'tight' },
  '2x2': column(8, header(false), hero('square'), rule(), board({ short: true })),
  '4x2': column(6, header(), hero('wide'), rule(), board({ then: true })),
  '4x4': column(8, header(), hero('wide'), rule(), board({ then: true })),
  '6x3': column(8, header(), hero('wide', true), rule(), board({ then: true })),
}, {}, {
  service: { light: '#13703d', dark: '#57d38c' },
  seats: { light: '#1f9d55', dark: '#4cd97b' },
  standing: { light: '#c98a00', dark: '#f5b83d' },
  full: { light: '#d1372c', dark: '#ff6b5e' },
  lastBus: { light: '#b36b00', dark: '#f5b83d' },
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
