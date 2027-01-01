// Pieces the train widgets share: line badges, LTA's warning yellow, signs and chips, and the made-up sample alerts.
import { circle, frame, icon, level, line, modify, rect, scene, sceneText, stack, text, when } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetRef } from 'haku-sdk/widgets'
import { busIcons } from './parts.ts'
import { lines } from '../runtime/lines.ts'

type Text = Parameters<typeof text>[0]
type Justify = 'start' | 'center' | 'end' | 'between'
export const words = (value: Text, size: number, weight: 'regular' | 'medium' = 'regular', max = 1) => text(value, 'body', { size, weight, lines: max, numerals: 'proportional' })
/** One line with room for the tails of g and y, which a tight line cuts off. */
export const roomy = (value: Text, size: number, weight: 'regular' | 'medium' = 'regular') => text(value, 'body', { size, weight, lines: 1, leading: 'normal', numerals: 'proportional' })
export const secondary = (node: WidgetNode) => level(node, 'secondary')
export const tertiary = (node: WidgetNode) => level(node, 'tertiary')
export const row = (gap: number, justify: Justify, ...children: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', justify, gap }, ...children)
/** Fills the tile, its children spread over the height. */
export const spread = (gap: number, ...children: WidgetNode[]) => stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap, fill: true }, ...children)
export const lead = (gap: number, ...children: WidgetNode[]) => stack({ axis: 'vertical', align: 'start', gap }, ...children)
export const wide = (gap: number, ...children: WidgetNode[]) => stack({ axis: 'vertical', align: 'stretch', gap }, ...children)
export const is = (field: WidgetRef, equals: string | boolean) => ({ field, equals })
export const isNot = (field: WidgetRef, equals: string) => ({ field, equals, not: true as const })
export const has = (field: WidgetRef) => ({ field, present: true })
export const lacks = (field: WidgetRef) => ({ field, present: false })

/** LTA's line colours; its signs' Warning Yellow (R252 G201 B23) on Precision Black (R46 G42 B37) for any trouble. */
export const palette = {
  NSL: { light: '#d42e12', dark: '#e0402a' }, EWL: { light: '#00863d', dark: '#0f9d4e' }, NEL: { light: '#9016b2', dark: '#a83cc9' },
  CCL: { light: '#fa9e0d', dark: '#fa9e0d' }, DTL: { light: '#005ec4', dark: '#2f7fe0' }, TEL: { light: '#94551f', dark: '#a9672f' },
  LRT: { light: '#66746a', dark: '#8a998e' },
  onLine: { light: '#ffffff', dark: '#ffffff' }, onCircle: { light: '#241a05', dark: '#241a05' },
  warning: { light: '#fcc917', dark: '#fcc917' }, black: { light: '#2e2a25', dark: '#1a1815' },
  ink: { light: '#17181a', dark: '#f4f4f5' }, good: { light: '#157a42', dark: '#4cd97b' },
  /** Inside a station's ring: the tile behind it. */
  tile: { light: '#f3f3f1', dark: '#1e1f22' },
}
export const paintOf = (code: string) => code.endsWith('LRT') || ['BPL', 'SKL', 'PGL'].includes(code) ? 'LRT' : code

/** The line's code on its colour. */
export const badge = (code: WidgetRef, height: number): WidgetNode[] => lines.map(({ code: name }) => {
  const width = Math.round(height * 2.15)
  const marks = [rect(0, 0, width, height, paintOf(name), height * 0.3), sceneText([width / 2, height * 0.51], name, height * 0.62, name === 'CCL' ? 'onCircle' : 'onLine', { weight: 'bold' })]
  return when(modify(scene([width, height], marks, { equivalent: name }), frame({ width, height })), is(code, name))
})

/** What is wrong, as a round sign: an exclamation mark, a clock or an i. */
export function sign(status: WidgetRef, size: number): WidgetNode[] {
  const inside = {
    down: [line(10, 5.6, 10, 11, 2.3, 'black', { cap: 'round' }), circle([10, 14.3], 1.35, 'black')],
    delay: [line(10, 5.4, 10, 10.4, 1.9, 'black', { cap: 'round' }), line(10, 10.4, 13.2, 12.4, 1.9, 'black', { cap: 'round' })],
    notice: [circle([10, 5.7], 1.35, 'black'), line(10, 9, 10, 14.4, 2.3, 'black', { cap: 'round' })],
  }
  const names = { down: 'Disrupted', delay: 'Delayed', notice: 'Notice' }
  return (['down', 'delay', 'notice'] as const).map(kind => when(modify(
    scene([20, 20], [circle([10, 10], 9.6, 'black'), circle([10, 10], 8.6, 'warning'), ...inside[kind]], { equivalent: names[kind] }),
    frame({ width: size, height: size })), is(status, kind)))
}

/** The same in a word on warning yellow. */
export const chip = (status: WidgetRef): WidgetNode[] => ([['down', 'Disruption', 78], ['delay', 'Delay', 46], ['notice', 'Notice', 52]] as const).map(([kind, word, width]) =>
  when(modify(scene([width, 20], [rect(0, 0, width, 20, 'warning', 6), sceneText([width / 2, 10.3], word, 12.5, 'black', { weight: 'semibold' })], { equivalent: word }), frame({ width, height: 20 })), is(status, kind)))

/** Free buses and shuttle trains' replacement buses, when LTA runs them. */
export const help = (bus: WidgetRef, shuttle: WidgetRef, size = 12): WidgetNode[] => [
  when(row(4, 'start', secondary(icon(busIcons.single, 'Free bus', size + 3)), secondary(words('Free bus', size))), is(bus, true)),
  when(row(4, 'start', secondary(icon('airport_shuttle', 'Free shuttle', size + 3, true)), secondary(words('Shuttle', size))), is(shuttle, true)),
]

/**
 * The affected stretch is one yellow shape with a thin dark edge round all of it (Jimmy, 24 Dec 2026), in both themes: the
 * whole stretch, track and stations, is drawn in the dark colour first and then again, narrower, in yellow.
 */
export const layers = [{ paint: 'black', edge: 1 }, { paint: 'warning', edge: 0 }] as const
export type Layer = typeof layers[number]
/** How strongly the unaffected part of a line shows while another part has trouble. */
export const dimmed = 0.4

/** The API guide's own examples (Annex C), for the previews: not live data. */
export const sampleAlerts = {
  normal: { value: { Status: 1, AffectedSegments: [], Message: [] } },
  northEast: {
    value: {
      Status: 2,
      AffectedSegments: [{ Line: 'NEL', Direction: 'HarbourFront', Stations: 'NE9,NE8,NE7,NE6', FreePublicBus: 'NE9,NE8,NE7,NE6', FreeMRTShuttle: 'NE9,NE8,NE7,NE6', MRTShuttleDirection: 'HarbourFront' }],
      Message: [{ Content: '1809hrs: NEL - Additional travelling time of 20 minutes between Boon Keng and Dhoby Ghaut stations towards HarbourFront station due to a signal fault.', CreatedDate: '2026-12-12 18:09:00' }],
    },
  },
}
export const sampleNow = new Date('2026-12-12T18:09:30+08:00')
