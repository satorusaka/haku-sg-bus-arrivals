// Train status (2.7.0): one quiet line while every train runs normally; the worst alert, large, when one doesn't.
import { circle, frame, icon, input, marquee, modify, paint, preview, repeatList, scene, stack, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode } from 'haku-sdk/widgets'
import { lines } from '../runtime/lines.ts'
import { readAlerts, trainsReport } from '../runtime/trains.ts'
import { trains } from './capability.ts'
import { badge, has, help, is, isNot, lacks, lead, paintOf, palette, row, sampleAlerts, sampleNow, secondary, sign, spread, tertiary, wide, words } from './train-parts.ts'

const t = input('trains', trains.name)
const a = (name: string) => t.field(`alert.${name}`)
const ok = is(t.field('state'), 'ok'), trouble = isNot(t.field('state'), 'ok')
const tick = (size: number) => paint(icon('check_circle', 'Normal', size, true), 'good')

/** The nine lines as dots in their colours. */
const dots = (size: number, gap: number): WidgetNode => {
  const width = lines.length * size + (lines.length - 1) * gap
  return modify(scene([width, size], lines.map(({ code }, i) => circle([i * (size + gap) + size / 2, size / 2], size / 2, paintOf(code))), { equivalent: 'Nine lines' }), frame({ width, height: size }))
}
/** "+20 min" with a small unit, or words such as "No service" a little smaller. */
const headline = (number: number, word: number) => [
  when(stack({ axis: 'horizontal', align: 'baseline', gap: 4 }, words(a('big'), number, 'medium'), secondary(words(a('unit'), Math.round(number * 0.45)))), has(a('unit'))),
  when(words(a('big'), word, 'medium'), lacks(a('unit'))),
]
/** Where it is, or LTA's own sentence when that names no stretch. */
const where = (size: number, max: number, weight: 'regular' | 'medium' = 'regular') => [
  when(words(a('stretch'), size, weight, max), has(a('stretch'))),
  when(words(a('message'), Math.min(size, 13), 'regular', max), lacks(a('stretch')), has(a('message'))),
]
const more = when(tertiary(words(t.field('more'), 12)), has(t.field('more')))
const since = when(value(a('since'), { format: 'time', level: 'tertiary', typography: { size: 13, weight: 'regular' } }), has(a('since')))
const towards = (word: string, size: number) => when(secondary(words({ join: ' ', parts: [word, a('towards')] }, size)), has(a('towards')))

const base = widget('satorusaka.sgbus.trainstatus', '1.0.0', 'Train status', [t], {
  '2x1..3x1': stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 9, fill: true },
    when(tick(26), ok), when(lead(0, words('All normal', 14, 'medium'), secondary(words('9 train lines', 11))), ok),
    when(lead(3, row(4, 'start', ...badge(a('code'), 16), ...sign(a('status'), 14), words(a('short'), 12, 'medium')),
      when(marquee(secondary(words(a('stretch'), 11))), has(a('stretch'))),
      when(marquee(secondary(words(a('message'), 11))), lacks(a('stretch')), has(a('message')))), trouble)),
  '2x2..3x8': spread(4,
    when(row(0, 'start', tick(34)), ok), when(lead(6, lead(1, words('Trains normal', 16, 'medium'), secondary(words('All 9 lines', 13))), dots(9, 5)), ok),
    when(row(4, 'between', row(6, 'start', ...badge(a('code'), 18), ...sign(a('status'), 16)), more), trouble),
    when(lead(2, ...headline(34, 21), ...where(12, 2)), trouble)),
  '4x2..8x3': spread(4,
    when(row(6, 'between', secondary(words('Trains', 13, 'medium')), dots(9, 5)), ok),
    when(row(12, 'start', tick(40), lead(0, words('All lines running normally', 18, 'medium'), secondary(words('No alerts from LTA', 13)))), ok),
    when(row(8, 'between', row(7, 'start', ...badge(a('code'), 18), words(a('name'), 14, 'medium')), row(8, 'end', more, since)), trouble),
    when(lead(1, row(8, 'start', ...sign(a('status'), 26), ...headline(32, 26)), ...where(14, 2)), trouble),
    when(row(12, 'start', towards('To', 12), ...help(a('bus'), a('shuttle'))), trouble)),
  '4x4..8x8': spread(8,
    when(secondary(words('Trains', 13, 'medium')), ok),
    when(lead(10, tick(56), lead(2, words('All lines running normally', 22, 'medium'), secondary(words('No alerts from LTA', 14)))), ok), when(row(0, 'start', dots(14, 9)), ok),
    when(row(8, 'between', row(8, 'start', ...badge(a('code'), 22), words(a('name'), 16, 'medium')), since), trouble),
    when(lead(3, row(8, 'start', ...sign(a('status'), 34), ...headline(44, 34)), when(words(a('stretch'), 16, 'medium', 2), has(a('stretch'))), towards('Towards', 13)), trouble),
    when(secondary(words(a('message'), 13, 'regular', 4)), trouble, has(a('message'))),
    when(row(14, 'start', ...help(a('bus'), a('shuttle'), 13)), trouble),
    when(wide(0, repeatList(t.field('others'), { limit: 3, gap: 6, item: item => row(8, 'start', ...badge(item.code!, 17), modify(words(item.detail!, 13), frame({ width: 'fill' })), words(item.short!, 13, 'medium')) })), has(t.field('more')))),
}, {}, palette)

export default preview(base, { reports: { trains: trainsReport(readAlerts(sampleAlerts.northEast, sampleNow), sampleNow) }, at: '2026-12-12T18:09:30', zone: 'Asia/Singapore' })
