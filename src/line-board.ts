// Train lines (2.8.0): all nine MRT and LRT lines and how each is running.
import { fixedSize, frame, layoutPriority, modify, paint, preview, repeatList, stack, when, widget, input } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetRef } from 'haku-sdk/widgets'
import { readAlerts, trainsReport } from '../runtime/trains.ts'
import { trains } from './capability.ts'
import { badge, chip, has, is, isNot, lead, palette, row, sampleAlerts, sampleNow, secondary, sign, spread, tertiary, words } from './train-parts.ts'

const t = input('trains', trains.name)
const state = t.field('state')
type Item = Readonly<Record<string, WidgetRef>>

const summary = (size: number) => [when(paint(words('All normal', size, 'medium'), 'good'), is(state, 'ok')), ...chip(state)]
const head = row(6, 'between', secondary(words('Trains', 13, 'medium')), ...summary(13))
/** "Normal" is quiet, anything else isn't. */
const short = (item: Item, weight: 'regular' | 'medium' = 'regular') => [
  when(tertiary(words(item.short!, 13, weight)), is(item.status!, 'ok')), when(words(item.short!, 13, weight), isNot(item.status!, 'ok')),
]
/** An advisory that names no line has nowhere to show among the lines. */
const general = when(secondary(words(t.field('alert.message'), 11)), isNot(state, 'ok'), { field: t.field('alert.code'), present: false }, has(t.field('alert.message')))

const cell = (item: Item): WidgetNode => modify(stack({ axis: 'vertical', align: 'center', justify: 'start', gap: 1 },
  ...badge(item.code!, 17), modify(stack({ axis: 'horizontal', align: 'center', justify: 'center', gap: 0 }, ...sign(item.status!, 13)), frame({ width: 13, height: 13 }))), frame({ width: 'fill' }))
const pair = (item: Item): WidgetNode => modify(row(7, 'start', ...badge(item.code!, 16), ...sign(item.status!, 14), ...short(item)), frame({ width: 'fill' }))
const full = (item: Item): WidgetNode => row(10, 'start', ...badge(item.code!, 19),
  modify(lead(0, when(words(item.name!, 14), is(item.status!, 'ok')),
    when(row(6, 'start', words(item.name!, 14, 'medium'), ...sign(item.status!, 14)), isNot(item.status!, 'ok')),
    when(secondary(words(item.detail!, 11)), has(item.detail!))), frame({ width: 'fill' })),
  ...short(item, 'medium').map(node => modify(node, layoutPriority(1))))

/** The status where there is just room for "No service". */
const small = (item: Item) => [
  when(tertiary(words(item.short!, 11)), is(item.status!, 'ok')), when(modify(words(item.short!, 11, 'medium'), fixedSize()), isNot(item.status!, 'ok')),
]
/** The line over its status, for a grid of three by three. */
const block = (item: Item): WidgetNode => modify(stack({ axis: 'vertical', align: 'center', justify: 'start', gap: 4 }, ...badge(item.code!, 26), ...small(item)), frame({ width: 'fill' }))
const slim = (item: Item): WidgetNode => row(5, 'between', row(5, 'start', ...badge(item.code!, 18), ...sign(item.status!, 13)), ...small(item))

const base = widget('satorusaka.sgbus.trains', '1.1.0', 'Train lines', [t], {
  '2x2': spread(6, row(0, 'start', ...summary(14)), repeatList(t.field('lines'), { limit: 9, columns: 3, gap: 4, item: cell })),
  '2x4': spread(8, row(0, 'start', ...summary(14)), repeatList(t.field('lines'), { limit: 9, gap: 4, justify: 'between', fill: true, item: slim })),
  '3x3': spread(10, head, repeatList(t.field('lines'), { limit: 9, columns: 3, gap: 15, item: block })),
  '4x2': spread(6, head, general, repeatList(t.field('lines'), { limit: 9, columns: 2, gap: 5, item: pair })),
  '4x4': spread(8, head, general, repeatList(t.field('lines'), { limit: 9, gap: 6, justify: 'between', fill: true, item: full })),
}, {}, palette)

export default preview(base, { reports: { trains: trainsReport(readAlerts(sampleAlerts.northEast, sampleNow), sampleNow) }, at: '2026-12-12T18:09:30', zone: 'Asia/Singapore' })
