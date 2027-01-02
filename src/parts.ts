// Pieces the bus widgets share: the service row, minutes, crowding meters, icons for words, the favourite's star, the
// header, the palette, the favourites setting and the made-up sample data. Each widget file builds its own layouts.
import { among, fitList, frame, icon, input, joined, level, listSetting, marquee, modify, padding, paint, rect, scene, setting, stack, text, value, when } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'
import { arrivals } from './capability.ts'

/** Every widget's one input: a stop's board. */
export const a = input('arrivals', arrivals.name)
export type Service = Readonly<Record<string, WidgetRef>>
/** A field of the report as a service, such as `first`. */
export const at = (path: string): Service => new Proxy({}, { get: (_, name) => a.field(`${path}.${String(name)}`) })
export const is = (field: WidgetRef, equals: string | boolean): WidgetPredicate => ({ field, equals })
export const ok = (s: Service) => is(s.status, 'ok')
const notOk = (s: Service): WidgetPredicate => ({ field: s.status, equals: 'ok', not: true })
export const type = (size: number, weight: 'regular' | 'medium' | 'bold' = 'regular') => ({ size, weight })
const loads = ['seats', 'standing', 'full'] as const
const loadNames = { seats: 'Seats available', standing: 'Standing available', full: 'Limited standing' } as const
export const column = (gap: number, ...children: WidgetNode[]) => stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap, fill: true }, ...children)
export const grow = (...children: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', gap: 0, fill: true }, ...children)

/**
 * The services the Owner stars on each tile (2.3.0): picked from the bound stop's services in Studio, up to 12, in their
 * order. A new tile has none. Binding another stop clears them.
 */
export const settings = {
  favourites: listSetting('Favourites', a.field('serviceNumbers'), { max: 12, initial: [], cards: ['Favourites', 'Other services'] }),
}
const favourites = setting(settings, 'favourites')
export const favourite = (s: Service): WidgetPredicate => among(s.no, favourites)

export const palette = {
  service: { light: '#13703d', dark: '#57d38c' },
  seats: { light: '#1f9d55', dark: '#4cd97b' },
  standing: { light: '#c98a00', dark: '#f5b83d' },
  full: { light: '#d1372c', dark: '#ff6b5e' },
  favourite: { light: '#b8860b', dark: '#ffd166' },
}

/**
 * How crowded the bus is, as three segments: one lit for seats, two for standing, three for limited standing, in LTA's
 * colours, the rest in the track colour.
 */
export function meter(s: Service, height: number): WidgetNode[] {
  return loads.map((load, index) => {
    const lit = index + 1
    // A pixel of room all round: the drawing's edge lands between screen pixels, which would shave the outer bars.
    const room = 1, bar = height / 2, gap = Math.max(1.5, Math.round(height * 0.44) / 2)
    const width = Math.ceil(bar * 3 + gap * 2 + room * 2), tall = height + room * 2
    const marks = [0, 1, 2].map(i => rect(room + i * (bar + gap), room, bar, height, i < lit ? load : 'track', bar / 2))
    return when(modify(scene([width, tall], marks, { equivalent: loadNames[load] }), frame({ width, height: tall })), ok(s), is(s.load, load))
  })
}

/** The extension's own icons, drawn from Singapore's bus signs: one windscreen, or two for a double deck. */
export const busIcons = { single: 'satorusaka.sgbus:bus_single_deck', double: 'satorusaka.sgbus:bus_double_deck' } as const
/** Which bus is coming, as an icon. LTA's bendy buses have one deck, so they share the single-deck icon. */
export const deckIcon = (s: Service, size: number): WidgetNode[] =>
  ([['Single deck', busIcons.single], ['Double deck', busIcons.double], ['Bendy', busIcons.single]] as const)
    .map(([deck, name]) => when(level(icon(name, deck, size), 'secondary'), ok(s), is(s.deck, deck)))

/** Minutes to the next bus, rounded down, Arr under a minute, with a small "min". Faded from the timetable. */
export function minutes(s: Service, size: number, weight: 'regular' | 'medium' = 'medium', unit = 'min'): WidgetNode[] {
  const shown = (ink: 'primary' | 'tertiary') => value(s.next, {
    format: 'duration', direction: 'until', style: 'minutes', words: { zero: 'Arr' }, unit, unitStyle: 'compact', fallback: '—', level: ink,
    typography: type(size, weight), unitTypography: { size: Math.max(10, Math.round(size * 0.55)), weight: 'regular' },
  })
  return [when(shown('primary'), ok(s), is(s.nextLive, true)), when(shown('tertiary'), ok(s), is(s.nextLive, false))]
}

/**
 * The bus after: in the rows the number alone, no "min"; under the hero, where there is room, with a small "min".
 * Faded from the timetable; a dash when there is none.
 */
export function then(s: Service, size: number, unit = false): WidgetNode[] {
  const shown = (live: boolean) => value(s.then, {
    format: 'duration', direction: 'until', style: 'minutes', words: { zero: 'Arr' }, fallback: '—', level: live ? 'secondary' : 'tertiary', typography: type(size),
    ...(unit ? { unit: 'min', unitStyle: 'compact' as const, unitTypography: { size: 10, weight: 'regular' as const } } : {}),
  })
  return [when(shown(true), ok(s), is(s.thenLive, true)), when(shown(false), ok(s), is(s.thenLive, false))]
}

/** The bus after with an arrow and a small "min": "→ 9 min". Not after a last bus. */
export const after = (s: Service, size: number, arrow = size + 1): WidgetNode => when(stack({ axis: 'horizontal', align: 'center', gap: 2 },
  level(icon('arrow_forward', 'Then', arrow), 'secondary'), ...then(s, size, true)), ok(s), is(s.lastBus, false), { field: s.then, present: true })

/** Why there is no time, as an icon: an hourglass while the service runs with no estimate, a stop sign outside its hours. */
export const noTime = (s: Service, size: number): WidgetNode[] => [
  when(level(icon('hourglass_empty', 'No estimate available', size), 'tertiary'), is(s.status, 'noEstimate')),
  when(level(icon('block', 'Not in operation', size), 'tertiary'), is(s.status, 'notInOperation')),
]

export function serviceNo(s: Service, size: number, width?: number): WidgetNode[] {
  const number = () => {
    const node = text(s.no, 'name', { ...type(size, 'bold'), numerals: 'tabular', lines: 1 })
    return width ? modify(node, frame({ width })) : node
  }
  return [when(paint(number(), 'service'), ok(s)), when(level(number(), 'tertiary'), notOk(s))]
}

/** A favourite's mark: a small filled star in gold. */
export const star = (s: Service, size: number): WidgetNode => when(paint(icon('star', 'Favourite', size, true), 'favourite'), favourite(s))

/** The service number with a favourite's star tucked after it, in a fixed column so destinations still line up. */
export function numbered(s: Service, size: number, width?: number): WidgetNode {
  const node = stack({ axis: 'horizontal', align: 'center', gap: 2 }, ...serviceNo(s, size), star(s, Math.min(16, Math.max(10, Math.round(size * 0.5)))))
  return width ? modify(node, frame({ width })) : node
}

/** Where the bus goes. A loop service gets a loop icon in place of the word "Loop". */
export function destination(s: Service, size: number): WidgetNode[] {
  // A destination too long for its box loops like iOS rather than cutting off.
  const words = (dim: boolean) => {
    const node = marquee(text(s.destination, 'body', { ...type(size), lines: 1, numerals: 'proportional' }))
    return dim ? level(node, 'tertiary') : node
  }
  const loop = (dim: boolean) => stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 4, fill: true },
    level(icon('repeat', 'Loop', Math.round(size * 1.05)), dim ? 'tertiary' : 'secondary'), words(dim))
  return [
    when(words(false), ok(s), is(s.loop, false)), when(loop(false), ok(s), is(s.loop, true)),
    when(words(true), notOk(s), is(s.loop, false)), when(loop(true), notOk(s), is(s.loop, true)),
  ]
}

/** The destination on a line of its own, for a column: a loop's filled line then only widens, never grows tall. */
export const destinationLine = (s: Service, size: number): WidgetNode =>
  stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 0 }, ...destination(s, size))

export type RowOptions = { then?: boolean; short?: boolean; size?: number }
/** One service on a line: number (and star), destination, crowding, minutes, and the bus after where there is room. */
export function row(s: Service, options: RowOptions = {}): WidgetNode {
  const size = options.size ?? 13
  // Minutes sit right-aligned in a fixed column, so every row's meter lines up whatever the number's width.
  const time = stack({ axis: 'horizontal', align: 'center', gap: 4 },
    // The narrowest tiles have no room for the deck beside the crowding.
    ...(options.short ? [] : deckIcon(s, size + 1)), ...meter(s, Math.round(size * 0.7)),
    modify(stack({ axis: 'horizontal', justify: 'end', align: 'center', gap: 0, fill: true }, ...minutes(s, size), ...noTime(s, size + 1)), frame({ width: Math.round(size * 3.1) })))
  return stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 8, fill: true },
    numbered(s, size, Math.round(size * 3.3)),
    ...(options.short ? [] : [grow(...destination(s, size))]),
    time,
    ...(options.then ? [modify(stack({ axis: 'horizontal', justify: 'end', align: 'baseline', gap: 0, fill: true }, ...then(s, size)), frame({ width: Math.round(size * 1.85) }))] : []),
  )
}

/**
 * A list of services: as many rows as fit (up to the 36 a stop reports), then "N more services". With `scroll`, rows that don't fit loop upward like
 * the marquee instead (Haku HAK-347), except under reduced motion. `air` adds room above and below each row.
 */
export const list = (source: WidgetRef, options: RowOptions & { air?: number; empty?: string; pin?: boolean; scroll?: boolean } = {}) => fitList(source, {
  limit: 36,
  ...(options.scroll ? { overflow: 'scroll' as const } : {}),
  row: item => options.air ? modify(column(0, row(item, options)), padding({ horizontal: 0, vertical: options.air })) : column(0, row(item, options)),
  ...(options.pin ? { pin: (item: Service) => [favourite(item)] } : {}),
  remainder: more('service', 'services'),
  empty: level(text(options.empty ?? 'No services', 'label', type(13)), 'tertiary'),
})

/** "NEXT BUS", the caption over the hero (or at the end of the header line where height is short). */
export const nextLabel = level(text('Next bus', 'caption', { size: 11, transform: 'uppercase', tracking: 'wide', weight: 'medium' }), 'tertiary')
/** The stop's name, then its code, the "Next bus" label or nothing. */
export const header = (end: 'code' | 'label' | 'none' = 'code'): WidgetNode => stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 6 },
  level(text(a.field('stop.name'), 'label', { ...type(13, 'medium'), lines: 1, numerals: 'proportional' }), 'secondary'),
  ...(end === 'code' ? [level(text(a.field('stop.code'), 'label', { ...type(13), numerals: 'tabular' }), 'tertiary')] : end === 'label' ? [nextLabel] : []))

/** Made-up sample data for the catalog, the preview and the loading skeleton: not real LTA data. */
export function sample() {
  const moment = Date.parse('2026-12-12T10:09:30Z')
  const time = (minutes: number) => new Date(moment + minutes * 60_000 + 20_000).toISOString()
  const s = (no: string, destination: string, next: number | null, then: number | null, more: Record<string, unknown> = {}) => ({
    no, destination, loop: false, status: next === null ? 'noEstimate' : 'ok', next: next === null ? null : time(next), nextLive: true,
    load: next === null ? null : 'seats', deck: next === null ? null : 'Single deck', then: then === null ? null : time(then),
    thenLive: true, lastBus: false, ...more,
  })
  const services = [
    s('858', 'Changi Airport', 0, 9, { deck: 'Double deck' }),
    s('969', 'Woodlands Int', 2, 14, { load: 'standing' }),
    s('811', 'Yishun Ave 6', 4, 12, { loop: true, deck: 'Double deck' }),
    s('85', 'Punggol Temp Int', 6, 18, { load: 'full' }),
    s('857', 'Bt Merah Int', 7, 21, { load: 'standing', thenLive: false, deck: 'Double deck' }),
    s('171', 'Bt Batok Int', 11, 25),
    s('39', 'Pasir Ris Int', 13, null, { load: 'standing', nextLive: false }),
    s('812', 'Yishun Ave 2', 17, 32, { loop: true, thenLive: false }),
    s('853', 'Bishan Int', 19, 31),
    s('860', 'Yishun Int', null, null),
    s('804', 'Yishun Ave 4', null, null, { loop: true, status: 'notInOperation' }),
  ]
  const [first, ...later] = services
  const byNumber = [...services].sort((a, b) => Number.parseInt(a.no) - Number.parseInt(b.no) || a.no.localeCompare(b.no))
  return {
    stop: { code: '59073', name: 'Opp Yishun Stn', road: 'Yishun Ave 2' }, first, later, services, byNumber,
    serviceNumbers: byNumber.map(service => service.no),
    updatedAt: new Date(moment).toISOString(),
  }
}
/** The preview's favourites. */
export const sampleSettings = { favourites: ['858', '85'] }

/** "2 more services": the line for the rows that don't fit. Haku can't always tell how many. */
export const more = (one: string, other: string) => ({ text: words, count }: Readonly<Record<'text' | 'count', WidgetRef>>) => {
  const line = (noun?: string) => text(noun ? joined(' ', words, noun) : words, 'label', { size: 11, leading: 'tight', numerals: 'proportional' })
  return stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 0 },
    when(line(one), { field: count, equals: 1 }), when(line(other), { field: count, above: 1 }), when(line(), { field: count, present: false }))
}
