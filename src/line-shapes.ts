// The shape of each line on its map. Straight lines share one drawing, spread over the width with the affected stretch
// placed from the report; loops and East West's branch are laid out by hand, station by station, after LTA's own maps:
// Circle as over the train doors when wide, and as on the network map when there is height for its ring.
import {
  add, circle, compare, div, frame, group, line, min, modify, mul, path, repeat, scale, scaleToFill, scene, sceneSize, sceneText, select, sub, transform,
} from 'haku-sdk/widgets'
import type { WidgetNode, WidgetRef, WidgetSceneMark, WidgetSceneNumber, WidgetScenePaint } from 'haku-sdk/widgets'
import { drawn, lineByCode, markAt, track } from '../runtime/lines.ts'
import { dimmed, hazard, paintOf } from './train-parts.ts'
import type { trainLineMap } from './capability.ts'

type Field = (name: keyof typeof trainLineMap.report.properties | `marks.${string}` | `spans.${string}`) => WidgetRef
const markOf = (f: Field, kind: 's' | 'e', i: number) => f(`marks.${markAt(kind, i).join('.')}`)
type Point = [number, number]
type Shape = { at: Record<string, Point>; edges: Record<string, Point[]> }
const round = (value: number) => Math.round(value * 10) / 10
const range = (from: number, to: number, skip: number[] = []) => Array.from({ length: to - from + 1 }, (_, i) => from + i).filter(n => !skip.includes(n))
const both = (a: string, b: string) => `${a}-${b}`
/** Full strength while all is normal; the rest of the line steps back while a stretch has trouble. */
const quiet = (f: Field) => select(f('located'), dimmed, 1)

// ── Straight lines ──────────────────────────────────────────────────────────────────────────────────────────────────

const edge = 7
export function straightMap(code: string, f: Field): WidgetNode {
  const l = lineByCode(code)!, count = track(l).length, branch = code === 'EWL', paint = paintOf(code)
  const r = count > 30 ? 3 : 4, y = branch ? 9 : 8, height = branch ? 34 : 16, right = sub(sceneSize.width, edge)
  const x = (i: WidgetSceneNumber) => add(edge, mul(i, div(sub(sceneSize.width, edge * 2), count - 1)))
  /** One affected stretch, from one position on the track to another (-1 for none): the band, its stations, and larger ones at the ends. */
  const affected = (from: WidgetRef, to: WidgetRef, most: number) => group([
    ...hazard(4).map(([paint, width, style]) => line(x(from), y, x(to), y, width, paint, { cap: 'butt', ...style })),
    repeat({ count: add(sub(to, from), 1), max: most }, i => stop([x(add(from, i)), y], r)),
    stop([x(from), y], r, 1.2), stop([x(to), y], r, 1.2),
  ], { opacity: select(compare('gte', from, 0), 1, 0) })

  // The Changi branch leaves at Tanah Merah, the fourth station from the right.
  /** A place that is `share` of the width, moved by `by`: x() worked out, so expressions stay shallow. */
  const across = (share: number, by: number) => add(mul(sceneSize.width, share), by)
  const low = height - 8, at = (count - 4) / (count - 1), fork = across(at, edge - edge * 2 * at), foot = across(at, edge - edge * 2 * at + 13)
  const middle = across((at + 1) / 2, (13 - edge * 2 * at) / 2)
  const branchTrack: [WidgetRef, WidgetSceneMark['type'], (stroke: number, paint: string, style?: object) => WidgetSceneMark][] = branch ? [
    [markOf(f, 'e', 0), 'path', (stroke, paint, style) => path([['M', fork, y], ['L', foot, low], ['L', middle, low]], { stroke, paint, cap: 'butt', join: 'round', ...style })],
    [markOf(f, 'e', 1), 'line', (stroke, paint, style) => line(middle, low, right, low, stroke, paint, { cap: 'butt', ...style })],
  ] : []
  const branchStops: [WidgetRef, WidgetSceneNumber][] = branch ? [[markOf(f, 's', 0), middle], [markOf(f, 's', 1), right]] : []

  return modify(scene('fill', [
    group([
      ...branchTrack.map(([, , draw]) => draw(3.6, paint)),
      line(edge, y, right, y, 3.6, paint, { cap: 'butt' }),
      repeat(count, i => circle([x(i), y], r, paint)), repeat(count, i => circle([x(i), y], r * 0.5, 'tile')),
      ...branchStops.flatMap(([, at]) => [circle([at, low], r, paint), circle([at, low], r * 0.5, 'tile')]),
    ], { opacity: quiet(f) }),
    ...branchTrack.map(([on, , draw]) => group(hazard(4).map(([paint, width, style]) => draw(width, paint, style)), { opacity: on })),
    affected(f('spans.a0'), f('spans.a1'), count), affected(f('spans.b0'), f('spans.b1'), Math.ceil(count / 2)),
    ...branchStops.map(([on, at]) => stop([at, low], r, on)),
  ], { equivalent: f('stations'), paints: stopPaint(r) }), frame({ width: 'fill', height }))
}

/** An affected station at its size from the report: 0 while it is fine, larger where the stretch ends. */
const stop = ([x, y]: [WidgetSceneNumber, WidgetSceneNumber], r: number, size: WidgetSceneNumber = 1): WidgetSceneMark =>
  group([circle([0, 0], r + 2.4, 'stop')], { transforms: [...(size === 1 ? [] : [scale(size)]), transform('translate', x, y)] })
/** The sign on such a station, a black dot and rim on yellow, as one paint: three circles each would outgrow a release. */
const stopPaint = (r: number): Record<string, WidgetScenePaint> => {
  const whole = r + 2.4, dot = r * 0.5 / whole, rim = (r + 1.4) / whole
  return { stop: { type: 'radial', center: [0, 0], radius: whole, stops: [[0, 'black'], [dot - 0.02, 'black'], [dot + 0.02, 'warning'], [rim - 0.02, 'warning'], [rim + 0.02, 'black'], [1, 'black']] } }
}

// ── Lines drawn by hand ─────────────────────────────────────────────────────────────────────────────────────────────

/** Puts stations evenly along a curve, 0 to 1, with the track between them. */
function chain(shape: Shape, codes: string[], curve: (at: number) => Point, closed = false) {
  const parts = closed ? codes.length : codes.length - 1
  codes.forEach((code, i) => { shape.at[code] ??= curve(i / parts) })
  for (let i = 0; i < parts; i++) {
    shape.edges[both(codes[i]!, codes[(i + 1) % codes.length]!)] = Array.from({ length: 7 }, (_, k) => curve((i + k / 6) / parts))
  }
}

/** A racetrack in a box, going round from the middle of its left or right end; a circle in a box taller than wide. */
function racetrack(x: number, top: number, width: number, room: number, start: 'left' | 'right', clockwise: boolean) {
  const height = Math.min(room, width), y = top + (room - height) / 2
  const r = height / 2, straight = width - height, arc = Math.PI * r, whole = 2 * (straight + arc)
  /** Clockwise from the middle of the right end. */
  const at = (distance: number): Point => {
    let s = ((distance % whole) + whole) % whole
    const turn = (cx: number, from: number): Point => [cx + r * Math.cos(from + s / r), y + r + r * Math.sin(from + s / r)]
    if (s <= arc / 2) return turn(x + width - r, 0)
    if ((s -= arc / 2) <= straight) return [x + width - r - s, y + height]
    if ((s -= straight) <= arc) return turn(x + r, Math.PI / 2)
    if ((s -= arc) <= straight) return [x + r + s, y]
    s -= straight
    return turn(x + width - r, Math.PI * 1.5)
  }
  return (part: number) => at((start === 'left' ? whole / 2 : 0) + (clockwise ? part : -part) * whole)
}

const circleCodes = (numbers: number[]) => numbers.map(n => `CC${n}`)
/** Where the network map puts Circle's stations, in its own pixels: a ring round (848, 785) of radius 307, and Dhoby Ghaut's branch. */
const networkMap: Record<number, Point> = {
  1: [848, 822], 2: [920, 876], 3: [990, 942], 4: [1100, 966], 5: [1124, 917], 6: [1141, 872], 7: [1152, 824], 8: [1155, 777], 9: [1148, 720], 10: [1130, 651],
  11: [1096, 598], 12: [1053, 550], 13: [995, 511], 14: [916, 485], 15: [838, 479], 16: [747, 494], 17: [682, 525], 19: [600, 602], 20: [564, 666], 21: [547, 723],
  22: [541, 783], 23: [543, 828], 24: [553, 870], 25: [568, 912], 26: [591, 954], 27: [621, 992], 28: [659, 1029], 29: [709, 1062], 30: [775, 1085], 31: [837, 1092],
  32: [897, 1088], 33: [976, 1062], 34: [1046, 1020],
}
function circleRing(width: number, height: number): Shape {
  const shape: Shape = { at: {}, edges: {} }, ratio = (height - 40) / 613, r = 307 * ratio, cx = width / 2, cy = height / 2
  const place = (n: number): Point => [cx + (networkMap[n]![0] - 848) * ratio, cy + (networkMap[n]![1] - 785.5) * ratio]
  const angle = (n: number) => { const [x, y] = place(n); return Math.atan2(y - cy, x - cx) }
  const on = (a: number): Point => [cx + r * Math.cos(a), cy + r * Math.sin(a)]
  const ring = range(4, 34, [18])
  ring.forEach((n, i) => {
    const next = ring[(i + 1) % ring.length]!, from = angle(n)
    let to = angle(next)
    if (to > from) to -= 2 * Math.PI
    shape.at[`CC${n}`] = on(from)
    shape.edges[both(`CC${n}`, `CC${next}`)] = range(0, 6).map(k => on(from + (to - from) * k / 6))
  })
  for (const n of [1, 2, 3]) shape.at[`CC${n}`] = place(n)
  const [one, two, three, four] = [1, 2, 3, 4].map(n => shape.at[`CC${n}`]!) as [Point, Point, Point, Point]
  shape.edges[both('CC1', 'CC2')] = [one, two]
  shape.edges[both('CC2', 'CC3')] = [two, three]
  const [out, into]: Point[] = [[three[0] + 12, three[1] + 12], [four[0] - 14, four[1] + 13]]
  shape.edges[both('CC3', 'CC4')] = range(0, 10).map(k => {
    const u = k / 10, v = 1 - u
    return [0, 1].map(i => v ** 3 * three[i]! + 3 * v * v * u * out![i]! + 3 * v * u * u * into![i]! + u ** 3 * four[i]!) as Point
  })
  return shape
}
function circleDoors(width: number, height: number): Shape {
  const shape: Shape = { at: {}, edges: {} }, x0 = 7, x1 = width - 7, y0 = 7, y1 = height - 7
  const corner = Math.min(12, (y1 - y0) / 2 - 2), inset = width > 200 ? 2 : 0, left = x0 + corner + inset, span = x1 - corner - inset - left
  const top = range(12, 27, [18]), bottom = [...range(29, 34), ...range(4, 10)]
  top.forEach((n, i) => { shape.at[`CC${n}`] = [left + span - span * i / 14, y0] })
  bottom.forEach((n, i) => { shape.at[`CC${n}`] = [left + span * i / 12, y1] })
  shape.at.CC28 = [x0, height / 2]
  shape.at.CC11 = [x1, height / 2]
  const run = (codes: string[]) => codes.slice(1).forEach((code, i) => { shape.edges[both(codes[i]!, code)] = [shape.at[codes[i]!]!, shape.at[code]!] })
  /** From the top or bottom edge round a corner to a side. */
  const bend = (ex: number, ey: number, sx: number, sy: number) => range(0, 6).map((k): Point => {
    const a = Math.PI / 2 * k / 6
    return [ex - sx * corner + sx * corner * Math.sin(a), ey - sy * corner + sy * corner * Math.cos(a)]
  })
  run(circleCodes(top)); run(circleCodes(bottom))
  const side = (a: number, b: number, curve: Point[]) => {
    const from = shape.at[`CC${a}`]!, to = shape.at[`CC${b}`]!
    shape.edges[both(`CC${a}`, `CC${b}`)] = [from, ...curve, to]
  }
  side(10, 11, bend(x1, y1, 1, 1)); side(11, 12, bend(x1, y0, 1, -1).reverse()); side(27, 28, bend(x0, y0, -1, -1)); side(28, 29, bend(x0, y1, -1, 1).reverse())
  // Dhoby Ghaut's branch runs inside the loop and joins at Promenade.
  const [join] = shape.at.CC4!, step = span / 12, by = y0 + (y1 - y0) * 0.56
  for (const n of [1, 2, 3]) shape.at[`CC${n}`] = [join - step * (4 - n), by]
  run(circleCodes([1, 2, 3]))
  shape.edges[both('CC3', 'CC4')] = [shape.at.CC3!, ...range(0, 7).map((k): Point => [join - step * 0.62 * (1 - k / 7), by + (y1 - by) * (1 - Math.cos(Math.PI * k / 7)) / 2])]
  return shape
}

function shapeOf(code: string, width: number, height: number): Shape {
  if (code === 'CCL') return height > 100 ? circleRing(width, height) : circleDoors(width, height)
  const shape: Shape = { at: {}, edges: {} }, tall = height - 14, numbered = (prefix: string, numbers: number[]) => numbers.map(n => prefix + n)
  if (code === 'BPL') {
    const stem = width * 0.38
    chain(shape, numbered('BP', range(1, 6)), at => [7 + stem * at, height / 2])
    chain(shape, numbered('BP', range(6, 13)), racetrack(7 + stem, 7, width - 14 - stem, tall, 'left', true), true)
    return shape
  }
  // Sengkang and Punggol: a west and an east loop that meet at the interchange.
  const hub = code === 'SKL' ? 'STC' : 'PTC', first = hub[0]!, counts = code === 'SKL' ? [8, 5] : [7, 7]
  const meet = code === 'SKL' && width > 200 && height < 100 ? width * 0.58 : width / 2
  chain(shape, [hub, ...numbered(`${first}W`, range(1, counts[0]!))], racetrack(7, 7, meet - 7, tall, 'right', false), true)
  chain(shape, [hub, ...numbered(`${first}E`, range(1, counts[1]!))], racetrack(meet, 7, width - 7 - meet, tall, 'left', false), true)
  return shape
}

const ringNames: [string, string][] = [
  ['CC1', 'Dhoby Ghaut'], ['CC4', 'Promenade'], ['CC9', 'Paya Lebar'], ['CC13', 'Serangoon'], ['CC15', 'Bishan'], ['CC17', 'Caldecott'], ['CC22', 'Buona Vista'], ['CC29', 'HarbourFront'], ['CC33', 'Marina Bay'],
]
type Label = { code?: string; text: string; at: Point; size: number; anchor?: 'start' | 'end' }
/** Names round Circle's ring, outside it as on LTA's maps; station codes inside the LRT loops. */
function labels(code: string, shape: Shape, width: number, height: number): Label[] {
  if (code === 'CCL') return ringNames.map(([station, text]) => {
    const [x, y] = shape.at[station]!, above = station === 'CC15' || station === 'CC1', right = x > width / 2
    return { code: station, text, at: above ? [x, y - 13] : [x + (right ? 11 : -11), y + (y > height * 0.78 ? 5 : y < height * 0.23 ? -4 : 0)], size: 10.5, ...(above ? {} : { anchor: right ? 'start' : 'end' }) }
  })
  const loops = code !== 'BPL'
  const codes = Object.entries(shape.at).filter(([station]) => !/TC$/.test(station)).map(([station, [x, y]]): Label => {
    const stem = !loops && Number(station.slice(2)) < 6
    const centre: Point = loops ? [station[1] === 'W' ? width / 4 : width * 0.75, height / 2] : [width * 0.7, height / 2]
    const dx = centre[0] - x, dy = centre[1] - y, away = Math.hypot(dx, dy) || 1
    return { code: station, text: station, at: stem ? [x, y - 13] : [x + dx / away * 20, y + dy / away * 15], size: 9 }
  })
  return loops ? [...codes, { text: 'West', at: [width / 4, height / 2], size: 13 }, { text: 'East', at: [width * 0.75, height / 2], size: 13 }] : codes
}

/** Leaves out the points a track doesn't bend at, so the release stays small. */
function simpler(list: Point[]): Point[] {
  if (list.length < 3) return list
  const [[x0, y0], [x1, y1]] = [list[0]!, list.at(-1)!], length = Math.hypot(x1 - x0, y1 - y0) || 1
  const off = list.map(([x, y]) => Math.abs((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) / length)
  const far = off.indexOf(Math.max(...off))
  return off[far]! < 0.12 ? [list[0]!, list.at(-1)!] : [...simpler(list.slice(0, far + 1)), ...simpler(list.slice(far)).slice(1)]
}

/** A line drawn by hand, in a drawing of this size that scales to its box. */
export function loopMap(code: string, f: Field, width: number, height: number, options: { r?: number; named?: boolean } = {}): WidgetNode {
  const l = lineByCode(code)!, shape = shapeOf(code, width, height), { stations, edges } = drawn(l), r = options.r ?? 4, paint = paintOf(code)
  const points = ([a, b]: [string, string]) => shape.edges[both(a, b)] ?? shape.edges[both(b, a)]!
  const commands = (list: Point[]) => simpler(list).map(([x, y], i): ['M' | 'L', number, number] => [i ? 'L' : 'M', round(x), round(y)])
  const place = (station: string): Point => { const [x, y] = shape.at[station]!; return [round(x), round(y)] }
  const mark = (station: string) => markOf(f, 's', stations.indexOf(station))
  return modify(scene([width, height], [
    group([
      path(edges.flatMap(pair => commands(points(pair))), { stroke: 3.6, paint, cap: 'round', join: 'round' }),
      // Stations as dots of one path each: a line of no length with round ends.
      ...([[r, paint], [r * 0.5, 'tile']] as const).map(([radius, paint]) =>
        path(stations.flatMap(station => [['M', ...place(station)], ['L', ...place(station)]] as ['M' | 'L', number, number][]), { stroke: radius * 2, paint, cap: 'round' })),
    ], { opacity: quiet(f) }),
    ...edges.map((pair, i) => group(hazard(4).map(([paint, width, style]) => path(commands(points(pair)), { stroke: width, paint, ...style })), { opacity: markOf(f, 'e', i) })),
    ...stations.map(station => stop(place(station), r, mark(station))),
    ...(options.named ? labels(code, shape, width, height) : []).flatMap(label => {
      const words = (paint: string, weight?: 'medium' | 'semibold') => sceneText([round(label.at[0]), round(label.at[1])], label.text, label.size, paint, { ...(label.anchor ? { anchor: label.anchor } : {}), ...(weight ? { weight } : {}) })
      if (!label.code) return [words('ink', 'medium')]
      const on = mark(label.code)
      return [group([words('secondary')], { opacity: sub(1, min(on, 1)) }), group([words('ink', 'semibold')], { opacity: min(on, 1) })]
    }),
  ], { equivalent: f('stations'), paints: stopPaint(r) }), frame({ width, height }), scaleToFill({ min: 0.5, max: 3 }))
}

// ── The station list ────────────────────────────────────────────────────────────────────────────────────────────────

/** The track beside one row of the station list: plain or affected above, below and at the station. */
export function rail(code: string, f: Field, item: Readonly<Record<string, WidgetRef>>): WidgetNode {
  const height = 27, x = 8, m = height / 2, bx = 26, branch = code === 'EWL', width = branch ? 34 : 16, paint = paintOf(code)
  const shown = (field: string, equals: number) => select(compare('eq', item[field]!, equals), 1, 0)
  const plain = (field: string, ...marks: WidgetSceneMark[]) => group(marks, { opacity: select(compare('gte', item[field]!, 1), 1, 0) })
  const seg = (field: string, x: number, y1: number, y2: number) => ({
    plain: plain(field, line(x, y1, x, y2, 5, paint, { cap: 'butt' })),
    bad: group(hazard(5).map(([paint, width, style]) => line(x, y1, x, y2, width, paint, { cap: 'butt', ...style })), { opacity: shown(field, 2) }),
  })
  const dot = (field: string, x: number) => ({
    plain: plain(field, circle([x, m], 6.5, paint), circle([x, m], 3.4, 'tile')),
    bad: group([circle([x, m], 7.5, 'black'), circle([x, m], 6.5, 'warning'), circle([x, m], 3, 'black')], { opacity: shown(field, 2) }),
  })
  const curve = (stroke: number, paint: string, style: object = {}) => path([['M', x, m], ['C', x + 12, m, bx, m + 4, bx, height]], { stroke, paint, cap: 'butt', ...style })
  const parts = [
    ...(branch ? [{ plain: plain('fork', curve(5, paint)), bad: group(hazard(5).map(([paint, width, style]) => curve(width, paint, style)), { opacity: shown('fork', 2) }) },
      seg('branchUp', bx, 0, m), seg('branchDown', bx, m, height), dot('branchDot', bx)] : []),
    seg('up', x, 0, m), seg('down', x, m, height), dot('dot', x),
  ]
  return modify(scene([width, height], [group(parts.map(part => part.plain), { opacity: quiet(f) }), ...parts.map(part => part.bad)], { equivalent: item.name! }), frame({ width, height }))
}
