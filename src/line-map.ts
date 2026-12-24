// Train line map (2.8.0): one line drawn in its own shape. When a stretch has trouble it turns LTA's warning yellow and
// the rest of the line steps back.
import { circle, fixedSize, frame, icon, input, line, marquee, modify, paint, preview, repeatList, scene, stack, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetRef } from 'haku-sdk/widgets'
import { lines } from '../runtime/lines.ts'
import { lineReport, listRows, readAlerts, tallRows } from '../runtime/trains.ts'
import { trainLineMap } from './capability.ts'
import { loopMap, rail, straightMap } from './line-shapes.ts'
import { badge, chip, has, help, is, isNot, lacks, layers, lead, paintOf, palette, roomy, row, sampleAlerts, sampleNow, secondary, spread, tertiary, wide, words } from './train-parts.ts'

const t = input('line', trainLineMap.name)
const f = (name: string) => t.field(name)
const ok = is(f('status'), 'ok'), trouble = isNot(f('status'), 'ok'), located = is(f('located'), true), vague = is(f('located'), false)
const straight = lines.filter(({ shape }) => shape === 'straight').map(({ code }) => code)
const loops = lines.filter(({ shape }) => shape === 'loop').map(({ code }) => code)
const isStraight = is(f('loop'), false), isLoop = is(f('loop'), true)
const each = (codes: string[], draw: (code: string) => WidgetNode) => codes.map(code => when(draw(code), is(f('code'), code)))

const head = (height: number) => row(6, 'between', row(7, 'start', ...badge(f('code'), height), words(f('name'), 14, 'medium')),
  when(paint(words('Normal', 13, 'medium'), 'good'), ok), ...chip(f('status')))
const noAlerts = (size: number) => secondary(words({ join: ' ', parts: ['No alerts at', f('stations')] }, size))
/** Free buses, or LTA's sentence where there are none. */
const under = [
  when(row(10, 'start', ...help(f('bus'), f('shuttle'))), { any: [{ field: f('bus'), equals: true }, { field: f('shuttle'), equals: true }] }),
  when(marquee(secondary(words(f('message'), 12))), is(f('bus'), false), is(f('shuttle'), false), has(f('message'))),
]
const short = (size: number) => modify(words(f('short'), size, 'medium'), fixedSize())
const grow = (...children: WidgetNode[]) => modify(stack({ axis: 'vertical', align: 'stretch', gap: 1 }, ...children), frame({ width: 'fill' }))
const stretch = (size: number) => when(marquee(words(f('stretch'), size, 'medium')), has(f('stretch')))

/** The affected stretch alone, end to end, or the whole line in its colour. */
const thread = (code: string | null) => modify(scene([14, 74], code
  ? [line(7, 10, 7, 64, 5, paintOf(code)), ...[10, 64].flatMap(y => [circle([7, y], 6.5, paintOf(code)), circle([7, y], 3.4, 'tile')])]
  : [...layers.flatMap(({ paint, edge }) => [line(7, 10, 7, 64, 5 + edge * 2, paint), ...[10, 64].map(y => circle([7, y], 6 + edge, paint))]), ...[10, 64].map(y => circle([7, y], 2.8, 'black'))],
{ equivalent: code ? 'Whole line' : 'Affected stretch' }), frame({ width: 14, height: 74 }))
const ends = (from: WidgetNode, middle: WidgetNode, to: WidgetNode) => lead(10, from, middle, to)

const small = spread(4,
  row(4, 'between', ...badge(f('code'), 18), when(paint(icon('check_circle', 'Normal', 18, true), 'good'), ok), when(words(f('short'), 14, 'medium'), trouble)),
  when(row(9, 'start', stack({ axis: 'horizontal', gap: 0 }, ...each(straight, thread)), ends(marquee(words(f('first'), 14, 'medium')), secondary(words(f('stations'), 11)), marquee(words(f('last'), 14, 'medium')))), ok, isStraight),
  when(row(9, 'start', thread(null), ends(marquee(words(f('from'), 14, 'medium')), secondary(words(f('between'), 11)), marquee(words(f('toName'), 14, 'medium')))), isStraight, has(f('toName'))),
  // One station, or a whole line, has no two ends to draw.
  when(lead(2, words(f('stretch'), 14, 'medium', 2), secondary(words(f('between'), 12))), isStraight, located, lacks(f('toName'))),
  ...each(loops, code => loopMap(code, t.field, 124, code === 'CCL' ? 50 : 46, code === 'CCL' ? { r: 1.9, band: true } : { r: 2.8 })).map(node => when(node, { any: [ok, located] })),
  when(lead(0, words('No alerts', 13, 'medium'), secondary(words(f('stations'), 12))), ok, isLoop),
  when(lead(0, words(f('from'), 13, 'medium'), secondary(words(f('to'), 12))), isLoop, has(f('toName'))),
  when(lead(0, words(f('stretch'), 13, 'medium'), secondary(words(f('between'), 12))), isLoop, located, lacks(f('toName'))),
  when(secondary(words(f('message'), 12, 'regular', 5)), trouble, vague))

const strip = spread(4, head(18),
  when(wide(4, row(6, 'between', secondary(words(f('first'), 11)), secondary(words(f('last'), 11))), ...each(straight, code => straightMap(code, t.field))), isStraight),
  ...each(loops, code => loopMap(code, t.field, 284, code === 'CCL' ? 62 : 54)),
  when(noAlerts(12), ok),
  when(row(8, 'between', grow(stretch(13), ...under.map(node => when(node, { any: [vague, isStraight] }))), short(17)), trouble))

const foot = (...above: WidgetNode[]) => [when(noAlerts(13), ok), when(row(8, 'between', grow(...above, ...under), short(18)), trouble)]

const station = (item: Readonly<Record<string, WidgetRef>>) => row(10, 'start',
  stack({ axis: 'horizontal', gap: 0 }, when(rail(false, t.field, item), isNot(f('code'), 'EWL')), when(rail(true, t.field, item), is(f('code'), 'EWL'))),
  modify(row(0, 'start',
    when(roomy(item.name!, 14, 'medium'), is(item.tone!, 'affected')), when(roomy(item.name!, 14), is(item.tone!, 'normal')),
    when(tertiary(roomy(item.name!, 14)), is(item.tone!, 'quiet')), when(tertiary(roomy(item.name!, 12)), is(item.tone!, 'fold'))), frame({ width: 'fill' })),
  when(tertiary(words(item.code!, 12)), has(item.code!)))

const list = (rows: 'rows' | 'tallRows', limit: number) => stack({ axis: 'vertical', align: 'stretch', justify: 'start', gap: 0, fill: true }, repeatList(f(rows), { limit, gap: 0, item: station }))

const full = spread(6, head(20),
  when(list('rows', listRows), isStraight),
  ...each(loops, code => loopMap(code, t.field, 284, 178, { r: code === 'CCL' ? 3.6 : 5, named: true })),
  ...foot(when(stretch(14), isLoop)))
/** Room for most of a line's stations, so every line is a list, the loops too. */
const tall = spread(6, head(20), list('tallRows', tallRows), ...foot())

const base = widget('satorusaka.sgbus.trainmap', '1.1.0', 'Train line map', [t], { '2x2': small, '4x2': strip, '4x4': full, '4x6': tall }, {}, palette)

export default preview(base, { reports: { line: lineReport('NEL', readAlerts(sampleAlerts.northEast, sampleNow), sampleNow)! }, at: '2026-12-12T18:09:30', zone: 'Asia/Singapore' })
