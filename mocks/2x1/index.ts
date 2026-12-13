// 2×1 directions for the bus arrivals widget, rendered by the SDK preview: npm run preview -- (entry is this file).
import { and, Caption, defineWidget, eq, fallback, format, HStack, item, join, Label, match, ne, not, palette, Repeat, Shape, Spacer, Text, VStack, Well } from '@haku/sdk'
import type { V2WidgetNode } from '@haku/sdk'
import { arrivals } from '../../src/index.ts'

type Expr = Parameters<typeof not>[0]
const f = (name: string) => item(name)
const ok = eq(f('status'), 'ok')
const raw = (at: Expr) => format.minutes(at, { round: 'down' })
const minutes = (at: Expr) => fallback(match(raw(at), { '0': 'Arr' }), format.minutes(at, { round: 'down' }))
const counting = (at: Expr) => ne(raw(at), '0')
const dot = (): V2WidgetNode[] => [
  Shape('circle', 'success', { when: eq(f('load'), 'seats') }),
  Shape('circle', 'warning', { when: eq(f('load'), 'standing') }),
  Shape('circle', 'danger', { when: eq(f('load'), 'full') }),
]
const no = (role: 'title' | 'label' | 'display') => Text(f('no'), { role, weight: 'bold', tabular: true, lines: 1, color: palette('service') })
const mins = (role: 'title' | 'label' | 'display' | 'body', extra = {}) => Text(minutes(f('next')), { role, tabular: true, lines: 1, ...extra })
const unit = (color: 'secondary' | 'tertiary' = 'tertiary') => Caption('min', { case: 'original', color, when: counting(f('next')) })
const first = (node: V2WidgetNode) => Repeat('arrivals.services', 1, node)
const palettes = { service: { light: '#13703d', dark: '#57d38c' } }

const at = (m: number) => new Date(Date.now() + m * 60_000 + 20_000).toISOString()
const svc = (rank: number, no: string, destination: string, next: number, then: number, load: string) => ({
  rank, no, noPadded: no.padEnd(3, ' '), destination, loop: false, status: 'ok', next: at(next), nextLive: true, load, deck: 'Double deck',
  then: at(then), thenLive: true, lastBus: false,
})
const sample = {
  stop: { code: '59073', name: 'Opp Yishun Stn', road: 'Yishun Ave 2' },
  services: [svc(0, '858', 'Changi Airport', 3, 11, 'standing'), svc(1, '969', 'Woodlands Int', 6, 14, 'seats'), svc(2, '811', 'Yishun Ave 6', 9, 21, 'seats')],
  more: { after2: 1, after5: 0, after8: 0 },
  updatedAt: new Date().toISOString(),
}
const make = (letter: string, title: string, root: V2WidgetNode) => defineWidget({
  key: `satorusaka.sgbus.mock${letter.toLowerCase()}`, release: '0.0.1', title: `${letter} · ${title}`, inputs: { arrivals }, palette: palettes,
  layouts: { '2x1': root }, preview: { inputs: { arrivals: sample } },
})

const then = (prefix = 'then ') => Caption(join('', prefix, raw(f('then'))), { case: 'original', color: 'tertiary', lines: 1 })

/** A: one big countdown. The number and the bus after on the left, minutes large on the right. No destination: 2×1 can't fit one. */
export const a = make('A', 'Countdown', first(HStack([
  VStack([no('title'), HStack([...dot(), then()], { gap: 1, align: 'center' })], { gap: 0, grow: true }),
  HStack([mins('display'), unit('secondary')], { gap: 1, align: 'end' }),
], { gap: 2, align: 'center' })))

/** B: mini board. The next two services, number, load and minutes, no destination. */
export const b = make('B', 'Two rows', VStack([
  Repeat('arrivals.services', 2, HStack([
    Text(f('noPadded'), { role: 'label', weight: 'bold', tabular: true, lines: 1, color: palette('service') }),
    Spacer(),
    ...dot(),
    Label(format.minutes(f('next'), { round: 'down', pad: 2 }), { tabular: true, weight: 'medium', when: counting(f('next')) }),
    Label('Arr', { weight: 'medium', when: not(counting(f('next'))) }),
    Caption('min', { case: 'original', color: 'tertiary', when: counting(f('next')) }),
  ], { gap: 1.5, align: 'center' }), { gap: 1 }),
], { justify: 'center', grow: true }))

/** C: now and next. The number, then this bus and the one after as two big numbers, the second faded. */
export const c = make('C', 'Now and next', VStack([first(HStack([
  no('title'),
  Spacer(),
  mins('title'),
  Text('/', { role: 'title', color: 'tertiary' }),
  Text(raw(f('then')), { role: 'title', tabular: true, color: 'tertiary' }),
  Caption('min', { case: 'original', color: 'tertiary' }),
], { gap: 1, align: 'center' }))], { justify: 'center', grow: true }))

/** D: route plate. The number on a plate, the countdown beside it with the bus after under it. */
export const d = make('D', 'Route plate', first(HStack([
  Well([Text(f('no'), { role: 'title', weight: 'bold', tabular: true, lines: 1, color: palette('service') })], { justify: 'center', align: 'center' }),
  VStack([
    HStack([mins('title'), unit()], { gap: 1, align: 'end' }),
    HStack([...dot(), then()], { gap: 1, align: 'center' }),
  ], { gap: 0, grow: true }),
], { gap: 2.5, align: 'center' })))

/** E: stop first. The stop's name on top, the next bus under it. */
export const e = make('E', 'Stop first', VStack([
  Caption({ bind: 'arrivals.stop.name' }, { color: 'tertiary', lines: 1 }),
  first(HStack([no('title'), Spacer(), ...dot(), mins('title'), unit()], { gap: 1.5, align: 'center' })),
], { gap: 1, justify: 'center', grow: true }))

export default { a, b, c, d, e }
