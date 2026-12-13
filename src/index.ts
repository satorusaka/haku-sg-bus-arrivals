// Singapore bus arrivals: one capability, reported by the adapter in adapter/, and the departures-board widget (direction D,
// Platform focus, in docs/PLAN.md). Build the release files with `npm run build`.
import {
  and, Caption, defineCapability, defineWidget, eq, fallback, format, gt, HStack, item, join, Label, match, ne, not, palette, Repeat,
  Shape, Spacer, Text, VStack,
} from '@haku/sdk'
import type { V2WidgetNode } from '@haku/sdk'

type Expr = Parameters<typeof not>[0]

const bus = (nullable = false) => ({ type: 'string' as const, maxLength: 32, nullable })

/**
 * One bus stop's next buses, as LTA DataMall reports them. Services with a next bus come first, soonest first; services
 * with no time follow, dimmed. `rank` is each service's place in that order, from 0. `more` counts the services a board
 * of 2, 5 or 8 rows (the next bus and the rest) leaves out, since a widget can't do arithmetic.
 */
export const arrivals = defineCapability({
  name: 'satorusaka.sgbus.arrivals.v1',
  report: {
    type: 'object',
    required: ['stop', 'services', 'more', 'updatedAt'],
    properties: {
      stop: {
        type: 'object', required: ['code', 'name'],
        properties: { code: { type: 'string', maxLength: 5 }, name: { type: 'string', maxLength: 64 }, road: { type: 'string', maxLength: 64, nullable: true } },
      },
      services: {
        type: 'array', maxItems: 60,
        items: {
          type: 'object',
          required: ['rank', 'no', 'noPadded', 'destination', 'loop', 'status', 'next', 'nextLive', 'load', 'deck', 'then', 'thenLive', 'lastBus'],
          properties: {
            rank: { type: 'integer', minimum: 0, maximum: 59 },
            no: { type: 'string', maxLength: 5 },
            /** The number padded with figure spaces to three digits' width, so a board's destinations line up. */
            noPadded: { type: 'string', maxLength: 8 },
            destination: { type: 'string', maxLength: 64 },
            /** A loop service: `destination` is where it turns back. */
            loop: { type: 'boolean' },
            /** ok: a next bus is known. noEstimate: in operation with no estimate. notInOperation: outside its hours. */
            status: { type: 'string', maxLength: 16, enum: ['ok', 'noEstimate', 'notInOperation'] },
            /** When the next bus arrives (ISO 8601), counted down on the display. */
            next: bus(true),
            /** True when the time comes from the bus's GPS, false when from the timetable. */
            nextLive: { type: 'boolean' },
            load: { type: 'string', maxLength: 8, enum: ['seats', 'standing', 'full'], nullable: true },
            deck: { type: 'string', maxLength: 16, enum: ['Single deck', 'Double deck', 'Bendy'], nullable: true },
            /** The bus after it. */
            then: bus(true),
            thenLive: { type: 'boolean' },
            /** The next bus is the service's last today. */
            lastBus: { type: 'boolean' },
          },
        },
      },
      more: {
        type: 'object', required: ['after2', 'after5', 'after8'],
        properties: { after2: { type: 'integer', minimum: 0 }, after5: { type: 'integer', minimum: 0 }, after8: { type: 'integer', minimum: 0 } },
      },
      updatedAt: { type: 'string', maxLength: 32 },
    },
  },
  actions: {},
})

const a = arrivals.input('arrivals')
const field = (name: string) => item(name)
const ok = eq(field('status'), 'ok')

// Minutes as LTA asks: rounded down, and under a minute reads Arr. One-digit minutes are padded so a column lines up.
const raw = (at: Expr) => format.minutes(at, { round: 'down' })
const minutes = (at: Expr) => fallback(match(raw(at), { '0': 'Arr' }), format.minutes(at, { round: 'down', pad: 2 }))
/** Shows "min" after a number, not after Arr. */
const counting = (at: Expr) => ne(raw(at), '0')

const loadName = match(field('load'), { seats: 'Seats available', standing: 'Standing available', full: 'Limited standing' })
const statusName = match(field('status'), { noEstimate: 'No est. available', notInOperation: 'Not in operation' })
const statusShort = match(field('status'), { noEstimate: 'No est.', notInOperation: 'Off' })

/** A small lit dot in LTA's load colours: green seats, amber standing, red limited standing. */
const loadDot = (when: Expr = ok): V2WidgetNode[] => [
  Shape('circle', 'success', { when: and(when, eq(field('load'), 'seats')) }),
  Shape('circle', 'warning', { when: and(when, eq(field('load'), 'standing')) }),
  Shape('circle', 'danger', { when: and(when, eq(field('load'), 'full')) }),
]

/** The service number in the board's green, dimmed when no bus is coming. */
const serviceNo = (role: 'title' | 'label' | 'display' = 'label', padded = false): V2WidgetNode[] => [
  Text(field(padded ? 'noPadded' : 'no'), { role, weight: 'bold', tabular: true, lines: 1, color: palette('service'), when: ok }),
  Text(field(padded ? 'noPadded' : 'no'), { role, weight: 'bold', tabular: true, lines: 1, color: 'tertiary', when: not(ok) }),
]

/** Where the bus goes: "Loop · Yishun Ave 6" for a loop service. */
const destination = (role: 'label' | 'body' | 'caption' = 'label') => [
  Text(join(' · ', match(field('loop'), { true: 'Loop' }), field('destination')), { role, lines: 1, grow: true, color: 'secondary', when: not(ok), case: 'original' }),
  Text(join(' · ', match(field('loop'), { true: 'Loop' }), field('destination')), { role, lines: 1, grow: true, when: ok, case: 'original' }),
]

/** A row's next-bus minutes, faded when they come from the timetable, or why there are none. */
const rowTime = (short = false): V2WidgetNode =>
  HStack([
    ...loadDot(),
    Label(minutes(field('next')), { tabular: true, lines: 1, weight: 'medium', when: and(ok, field('nextLive')) }),
    Label(minutes(field('next')), { tabular: true, lines: 1, weight: 'medium', color: 'tertiary', when: and(ok, not(field('nextLive'))) }),
    Caption('min', { case: 'original', color: 'tertiary', when: and(ok, counting(field('next'))) }),
    Caption(short ? statusShort : statusName, { case: 'original', color: 'tertiary', lines: 1, when: not(ok) }),
  ], { gap: 1, align: 'center' })

/** The bus after, in a narrow column at the right: faded, a figure dash (a digit's width) when none. */
const noThen = '\u2007\u2012'
const thenColumn: V2WidgetNode =
  HStack([
    Label(fallback(format.minutes(field('then'), { round: 'down', pad: 2 }), noThen), { tabular: true, lines: 1, color: 'tertiary', when: and(ok, not(field('thenLive'))) }),
    Label(fallback(format.minutes(field('then'), { round: 'down', pad: 2 }), noThen), { tabular: true, lines: 1, color: 'secondary', when: and(ok, field('thenLive')) }),
  ], { justify: 'end', when: ok })

const row = (options: { then?: boolean; short?: boolean } = {}): V2WidgetNode =>
  HStack([
    ...serviceNo('label', true),
    // At 2 wide a destination would only show its first letter, so the row keeps the number and time.
    ...(options.short ? [Spacer()] : destination('label')),
    rowTime(options.short),
    ...(options.then ? [thenColumn] : []),
  ], { gap: 3, align: 'center' })

/** Every service but the hero, in arrival order. */
const rows = (limit: number, options: { then?: boolean; short?: boolean; gap?: number } = {}) =>
  Repeat('arrivals.services', limit, row(options), { where: gt(field('rank'), 0), gap: options.gap ?? 1.5 })

const more = (key: 'after2' | 'after5' | 'after8') =>
  HStack([Spacer(), Caption(join('', '+', a.bind(`more.${key}`), ' more'), { case: 'original', color: 'tertiary', when: gt(a.bind(`more.${key}`), 0) })])

/** Stop name and code. The display's own clock tells the time, so the board doesn't repeat it. */
const header = (code = true): V2WidgetNode =>
  Caption(code ? join(' · ', a.bind('stop.name'), a.bind('stop.code')) : a.bind('stop.name'), { lines: 1, color: 'secondary' })

/** The deck, load and the bus after, under the hero: "Double deck · Seats available ● Then 9 min". */
const heroDetail = (deck: boolean): V2WidgetNode =>
  HStack([
    Caption(deck ? join(' · ', field('deck'), loadName) : loadName, { case: 'original', color: 'secondary', lines: 1, when: ok }),
    ...loadDot(),
    Caption('Last bus', { case: 'original', color: 'warning', when: and(ok, field('lastBus')) }),
    Caption(join(' ', 'Then', format.minutes(field('then'), { round: 'down' }), 'min'), { case: 'original', color: 'secondary', lines: 1, when: and(ok, field('then'), not(field('lastBus'))) }),
  ], { gap: 2, align: 'center' })

/** The next bus, large: number, destination and minutes on one line, details under. */
const hero = (size: 'wide' | 'square', deck = false): V2WidgetNode => Repeat('arrivals.services', 1, size === 'wide'
  ? VStack([
    HStack([
      ...serviceNo('display'),
      ...destination('body'),
      Text(minutes(field('next')), { role: 'display', tabular: true, lines: 1, when: and(ok, field('nextLive')) }),
      Text(minutes(field('next')), { role: 'display', tabular: true, lines: 1, color: 'tertiary', when: and(ok, not(field('nextLive'))) }),
      Caption('min', { case: 'original', color: 'secondary', when: and(ok, counting(field('next'))) }),
      Label(statusName, { color: 'tertiary', lines: 1, when: not(ok) }),
    ], { gap: 3, align: 'end' }),
    heroDetail(deck),
  ], { gap: 1 })
  : VStack([
    HStack([
      ...serviceNo('title'),
      Spacer(),
      Text(minutes(field('next')), { role: 'title', tabular: true, lines: 1, when: and(ok, field('nextLive')) }),
      Text(minutes(field('next')), { role: 'title', tabular: true, lines: 1, color: 'tertiary', when: and(ok, not(field('nextLive'))) }),
      Caption('min', { case: 'original', color: 'secondary', when: and(ok, counting(field('next'))) }),
      Label(statusShort, { color: 'tertiary', when: not(ok) }),
    ], { gap: 1, align: 'end' }),
    HStack([...destination('caption'), ...loadDot()], { gap: 1, align: 'center' }),
  ], { gap: 0.5 }))

/** 2×1: the next bus alone. The number and minutes share a line so the destination gets the tile's full width. */
const compact: V2WidgetNode = Repeat('arrivals.services', 1, VStack([
  HStack([
    ...serviceNo('title'),
    Spacer(),
    ...loadDot(),
    Label(minutes(field('next')), { tabular: true, weight: 'medium', when: and(ok, field('nextLive')) }),
    Label(minutes(field('next')), { tabular: true, weight: 'medium', color: 'tertiary', when: and(ok, not(field('nextLive'))) }),
    Caption('min', { case: 'original', color: 'tertiary', when: and(ok, counting(field('next'))) }),
    Caption(join(' ', '·', format.minutes(field('then'), { round: 'down' })), { case: 'original', color: 'tertiary', when: and(ok, field('then')) }),
    Caption(statusShort, { case: 'original', color: 'tertiary', when: not(ok) }),
  ], { gap: 1, align: 'center' }),
  Caption(join(' · ', match(field('loop'), { true: 'Loop' }), field('destination')), { case: 'original', color: 'secondary', lines: 1 }),
], { gap: 0.5 }))

const rule = Shape('rule', 'fillStrong')

export const widget = defineWidget({
  key: 'satorusaka.sgbus.arrivals',
  release: '1.0.0',
  title: 'Bus arrivals',
  inputs: { arrivals },
  palette: { service: { light: '#13703d', dark: '#57d38c' } },
  layouts: {
    '2x1': VStack([compact], { justify: 'center', align: 'stretch', grow: true }),
    '2x2': VStack([header(false), hero('square'), rule, rows(2, { short: true })], { gap: 2 }),
    '4x2': VStack([header(), hero('wide'), rule, rows(1, { then: true }), Spacer(), more('after2')], { gap: 1 }),
    '4x4': VStack([header(), hero('wide'), rule, rows(7, { then: true, gap: 3 }), Spacer(), more('after8')], { gap: 2 }),
    '6x3': VStack([header(), hero('wide', true), rule, rows(4, { then: true, gap: 2.5 }), Spacer(), more('after5')], { gap: 2 }),
  },
  preview: { inputs: { arrivals: sample() } },
})

/** Sample data for `npm run preview`: an afternoon at a made-up stop. Not real LTA data. */
function sample() {
  const at = (minutes: number) => new Date(Date.now() + minutes * 60_000 + 20_000).toISOString()
  const s = (no: string, destination: string, next: number | null, then: number | null, more: Partial<Record<string, unknown>> = {}) =>
    ({ no, destination, loop: false, status: next === null ? 'noEstimate' : 'ok', next: next === null ? null : at(next), nextLive: true,
      load: next === null ? null : 'seats', deck: next === null ? null : 'Single deck', then: then === null ? null : at(then), thenLive: true, lastBus: false, ...more })
  const services = [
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
  ].map((service, rank) => ({ rank, noPadded: service.no.padEnd(3, '\u2007'), ...service }))
  const left = (shown: number) => Math.max(0, services.length - 1 - shown)
  return {
    stop: { code: '59073', name: 'Opp Yishun Stn', road: 'Yishun Ave 2' },
    services,
    more: { after2: left(1), after5: left(4), after8: left(7) },
    updatedAt: new Date().toISOString(),
  }
}

export default { arrivals, widget }
