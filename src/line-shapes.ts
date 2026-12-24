// The shape of each line on its map. Straight lines share one drawing, spread over the width with the affected stretch
// placed from the report; loops and East West's branch are laid out by hand, station by station, after LTA's own maps:
// Circle as over the train doors when wide, and as on the network map when there is height for its ring.
import {
  add, circle, compare, div, frame, group, line, min, modify, mul, overlay, path, repeat, scale, scaleToFill, scene, sceneSize, sceneText, select, sub, transform,
} from 'haku-sdk/widgets'
import type { WidgetNode, WidgetRef, WidgetSceneMark, WidgetSceneNumber, WidgetScenePaint } from 'haku-sdk/widgets'
import { drawn, lineByCode, markAt, tints, track } from '../runtime/lines.ts'
import { dimmed, layers, paintOf } from './train-parts.ts'
import type { Layer } from './train-parts.ts'
import type { trainLineMap } from './capability.ts'

type Field = (name: keyof typeof trainLineMap.report.properties | `marks.${string}` | `spans.${string}`) => WidgetRef
const markOf = (f: Field, kind: 's' | 'e', i: number) => f(`marks.${markAt(kind, i).join('.')}`)
type Point = [number, number]
/** Where a track goes next: straight to a point, or along a curve by its two control points and its end. */
type Part = Point | [Point, Point, Point]
type Track = [Point, ...Part[]]
type PathCommand = Parameters<typeof path>[0][number]
type Shape = { at: Record<string, Point>; edges: Record<string, Track> }
const round = (value: number) => Math.round(value * 10) / 10
const range = (from: number, to: number, skip: number[] = []) => Array.from({ length: to - from + 1 }, (_, i) => from + i).filter(n => !skip.includes(n))
const both = (a: string, b: string) => `${a}-${b}`
/** Full strength while all is normal; the rest of the line steps back while a stretch has trouble. */
const quiet = (f: Field) => select(f('located'), dimmed, 1)

/** Part of a circle as curves, a quarter turn at most each. */
function arcOf(cx: number, cy: number, r: number, from: number, to: number): Part[] {
  const count = Math.max(1, Math.ceil(Math.abs(to - from) / (Math.PI / 2) - 1e-6)), turn = (to - from) / count, reach = r * 4 / 3 * Math.tan(turn / 4)
  const on = (a: number, out: number): Point => [cx + r * Math.cos(a) - out * Math.sin(a), cy + r * Math.sin(a) + out * Math.cos(a)]
  return Array.from({ length: count }, (_, i): Part => { const a = from + turn * i, b = a + turn; return [on(a, reach), on(b, -reach), on(b, 0)] })
}

// ── Straight lines ──────────────────────────────────────────────────────────────────────────────────────────────────

const edge = 7
export function straightMap(code: string, f: Field): WidgetNode {
  const l = lineByCode(code)!, count = track(l).length, branch = code === 'EWL', paint = paintOf(code)
  const r = count > 30 ? 3 : 4, y = branch ? 9 : 8, height = branch ? 34 : 16, right = sub(sceneSize.width, edge)
  const step = div(sub(sceneSize.width, edge * 2), count - 1), x = (i: WidgetSceneNumber) => add(edge, mul(i, step))
  /** One affected stretch, from one position on the track to another (-1 for none): its track, its stations, and larger ones at the ends. */
  const affected = (layer: Layer, from: WidgetRef, to: WidgetRef) => {
    const { paint, edge } = layer, length = mul(sub(to, from), step)
    // Stations as the dashes of one line, each of no length with round ends: a repeat would cost far more.
    const dots = (size: number, paint: string) => line(0, 0, length, 0, round(size), paint, { cap: 'round', dash: [0.01, step] })
    return group([
      line(0, 0, length, 0, 4 + edge * 2, paint, { cap: 'butt' }), dots((r + 1.4 + edge) * 2, paint), ...(edge ? [] : [dots(r, 'black')]),
      stop(layer, [0, 0], r, 1.2), stop(layer, [length, 0], r, 1.2),
    ], { opacity: select(compare('gte', from, 0), 1, 0), transforms: [transform('translate', x(from), y)] })
  }

  // The Changi branch leaves at Tanah Merah, the fourth station from the right.
  /** A place that is `share` of the width, moved by `by`: x() worked out, so expressions stay shallow. */
  const across = (share: number, by: number) => add(mul(sceneSize.width, share), by)
  const low = height - 8, at = (count - 4) / (count - 1), fork = across(at, edge - edge * 2 * at), foot = across(at, edge - edge * 2 * at + 15)
  const bend = across(at, edge - edge * 2 * at + 7.5)
  const middle = across((at + 1) / 2, (15 - edge * 2 * at) / 2)
  const branchTrack: [WidgetRef, (stroke: number, paint: string) => WidgetSceneMark][] = branch ? [
    [markOf(f, 'e', 0), (stroke, paint) => path([['M', fork, y], ['C', bend, y, bend, low, foot, low], ['L', middle, low]], { stroke, paint, cap: 'butt', join: 'round' })],
    [markOf(f, 'e', 1), (stroke, paint) => line(middle, low, right, low, stroke, paint, { cap: 'butt' })],
  ] : []
  const branchStops: [WidgetRef, WidgetSceneNumber][] = branch ? [[markOf(f, 's', 0), middle], [markOf(f, 's', 1), right]] : []

  return modify(scene('fill', [
    group([
      ...branchTrack.map(([, draw]) => draw(3.6, paint)),
      line(edge, y, right, y, 3.6, paint, { cap: 'butt' }),
      repeat(count, i => circle([x(i), y], r, paint)), repeat(count, i => circle([x(i), y], r * 0.5, 'tile')),
      ...branchStops.flatMap(([, at]) => [circle([at, low], r, paint), circle([at, low], r * 0.5, 'tile')]),
    ], { opacity: quiet(f) }),
    ...layers.flatMap(layer => [
      ...branchTrack.map(([on, draw]) => group([draw(4 + layer.edge * 2, layer.paint)], { opacity: on })),
      affected(layer, f('spans.a0'), f('spans.a1')), affected(layer, f('spans.b0'), f('spans.b1')),
      ...branchStops.map(([on, at]) => stop(layer, [at, low], r, on)),
    ]),
  ], { equivalent: f('stations'), paints: stopPaint(r) }), frame({ width: 'fill', height }))
}

/** An affected station at its size from the report: 0 while it is fine, larger where the stretch ends. */
const stop = ({ edge }: Layer, [x, y]: [WidgetSceneNumber, WidgetSceneNumber], r: number, size: WidgetSceneNumber = 1): WidgetSceneMark =>
  edge ? circle([x, y], typeof size === 'number' ? round((r + 1.4) * size + edge) : mul(size, round(r + 1.4 + edge)), 'black')
    : group([circle([0, 0], round(r + 1.4), 'stop')], { transforms: [...(size === 1 ? [] : [scale(size)]), transform('translate', x, y)] })
/** Yellow with a black dot in the middle, as one paint: two circles each would outgrow a release. */
const stopPaint = (r: number): Record<string, WidgetScenePaint> => {
  const whole = round(r + 1.4), dot = Math.round(r * 50 / whole) / 100
  return { stop: { type: 'radial', center: [0, 0], radius: whole, stops: [[0, 'black'], [+(dot - 0.02).toFixed(2), 'black'], [+(dot + 0.02).toFixed(2), 'warning'], [1, 'warning']] } }
}

// ── Lines drawn by hand ─────────────────────────────────────────────────────────────────────────────────────────────

type Curve = { at: (part: number) => Point; between: (from: number, to: number) => Part[] }
/** Puts stations evenly along a curve, 0 to 1, with the track between them. */
function chain(shape: Shape, codes: string[], curve: Curve, closed = false) {
  const parts = closed ? codes.length : codes.length - 1
  codes.forEach((code, i) => { shape.at[code] ??= curve.at(i / parts) })
  for (let i = 0; i < parts; i++) shape.edges[both(codes[i]!, codes[(i + 1) % codes.length]!)] = [curve.at(i / parts), ...curve.between(i / parts, (i + 1) / parts)]
}

/** A racetrack in a box, going round from the middle of its left or right end; a circle in a box taller than wide. */
function racetrack(x: number, top: number, width: number, room: number, start: 'left' | 'right', clockwise: boolean): Curve {
  const height = Math.min(room, width), y = top + (room - height) / 2
  const r = height / 2, straight = width - height, half = Math.PI * r, whole = 2 * (straight + half)
  // Clockwise from the right end's top: round the right end, back along the bottom, round the left end, along the top.
  const ends = [half, half + straight, half * 2 + straight, whole]
  const turned = (cx: number, from: number, s: number): Point => [cx + r * Math.cos(from + s / r), y + r + r * Math.sin(from + s / r)]
  const right = x + width - r, left = x + r
  const wrap = (distance: number) => ((distance % whole) + whole) % whole
  const at = (distance: number): Point => {
    const s = wrap(distance)
    if (s <= ends[0]!) return turned(right, -Math.PI / 2, s)
    if (s <= ends[1]!) return [right - (s - ends[0]!), y + height]
    if (s <= ends[2]!) return turned(left, Math.PI / 2, s - ends[1]!)
    return [left + (s - ends[2]!), y]
  }
  /** From one distance to a later one, a part for each end and side it runs along. */
  const forward = (from: number, to: number): Part[] => {
    const parts: Part[] = []
    for (let s = from; to - s > 1e-6;) {
      const here = wrap(s + 1e-7), i = ends.findIndex(end => here < end), step = Math.min(to - s, ends[i]! - wrap(s + 1e-7) + 1e-7), next = s + step
      const turn = (cx: number, base: number, begin: number) => { const a = base + (here - begin) / r; return arcOf(cx, y + r, r, a, a + step / r) }
      parts.push(...(i === 0 ? turn(right, -Math.PI / 2, 0) : i === 2 ? turn(left, Math.PI / 2, ends[1]!) : [at(next)]))
      s = next
    }
    return parts
  }
  const first = half / 2 + (start === 'left' ? whole / 2 : 0)
  if (clockwise) return { at: part => at(first + part * whole), between: (from, to) => forward(first + from * whole, first + to * whole) }
  // The other way round is the same track turned upside down.
  const flip = ([px, py]: Point): Point => [px, y * 2 + height - py]
  return { at: part => flip(at(first + part * whole)), between: (from, to) => forward(first + from * whole, first + to * whole).map(part => isCurve(part) ? part.map(flip) as Part : flip(part)) }
}
const isCurve = (part: Part): part is [Point, Point, Point] => Array.isArray(part[0])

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
    shape.edges[both(`CC${n}`, `CC${next}`)] = [on(from), ...arcOf(cx, cy, r, from, to)]
  })
  for (const n of [1, 2, 3]) shape.at[`CC${n}`] = place(n)
  const [one, two, three, four] = [1, 2, 3, 4].map(n => shape.at[`CC${n}`]!) as [Point, Point, Point, Point]
  shape.edges[both('CC1', 'CC2')] = [one, two]
  shape.edges[both('CC2', 'CC3')] = [two, three]
  const [out, into]: Point[] = [[three[0] + 12, three[1] + 12], [four[0] - 14, four[1] + 13]]
  shape.edges[both('CC3', 'CC4')] = [three, [out!, into!, four]]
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
  /** From a station on the top or bottom edge round a corner to a side: which corner, as -1 or 1 across and down. */
  const side = (a: number, b: number, across: number, down: number) => {
    const cx = across > 0 ? x1 - corner : x0 + corner, cy = down > 0 ? y1 - corner : y0 + corner
    shape.edges[both(`CC${a}`, `CC${b}`)] = [shape.at[`CC${a}`]!, [cx, cy + down * corner], ...arcOf(cx, cy, corner, down * Math.PI / 2, across > 0 ? 0 : down * Math.PI), shape.at[`CC${b}`]!]
  }
  run(circleCodes(top)); run(circleCodes(bottom))
  side(10, 11, 1, 1); side(12, 11, 1, -1); side(27, 28, -1, -1); side(29, 28, -1, 1)
  // Dhoby Ghaut's branch runs inside the loop and joins at Promenade.
  const [join] = shape.at.CC4!, step = span / 12, by = y0 + (y1 - y0) * 0.56
  for (const n of [1, 2, 3]) shape.at[`CC${n}`] = [join - step * (4 - n), by]
  run(circleCodes([1, 2, 3]))
  const away = join - step * 0.62, reach = step * 0.3
  shape.edges[both('CC3', 'CC4')] = [shape.at.CC3!, [away, by], [[away + reach, by], [join - reach, y1], [join, y1]]]
  return shape
}

function shapeOf(code: string, width: number, height: number): Shape {
  if (code === 'CCL') return height > 100 ? circleRing(width, height) : circleDoors(width, height)
  const shape: Shape = { at: {}, edges: {} }, tall = height - 14, numbered = (prefix: string, numbers: number[]) => numbers.map(n => prefix + n)
  if (code === 'BPL') {
    const stem = width * 0.38
    chain(shape, numbered('BP', range(1, 6)), { at: at => [7 + stem * at, height / 2], between: (_, to) => [[7 + stem * to, height / 2]] })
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

/** Without the moves to where the path already is, so the release stays small. */
const joined = (list: PathCommand[]) => list.filter((command, i) => !(command[0] === 'M' && i && String(list[i - 1]!.slice(-2)) === String(command.slice(-2))))

/** A line drawn by hand, in a drawing of this size that scales to its box. `band` marks trouble without its stations, for a small drawing with many. */
export function loopMap(code: string, f: Field, width: number, height: number, options: { r?: number; named?: boolean; band?: boolean } = {}): WidgetNode {
  const l = lineByCode(code)!, shape = shapeOf(code, width, height), { stations, edges } = drawn(l), r = options.r ?? 4, paint = paintOf(code)
  const points = ([a, b]: [string, string]) => shape.edges[both(a, b)] ?? shape.edges[both(b, a)]!
  const commands = ([from, ...parts]: Track): PathCommand[] => [['M', round(from[0]), round(from[1])], ...parts.map((part): PathCommand => {
    if (!isCurve(part)) return ['L', round(part[0]), round(part[1])]
    const [[ax, ay], [bx, by], [x, y]] = part
    return ['C', round(ax), round(ay), round(bx), round(by), round(x), round(y)]
  })]
  const place = (station: string): Point => { const [x, y] = shape.at[station]!; return [round(x), round(y)] }
  const mark = (station: string) => markOf(f, 's', stations.indexOf(station))
  return modify(scene([width, height], [
    group([
      path(joined(edges.flatMap(pair => commands(points(pair)))), { stroke: 3.6, paint, cap: 'round', join: 'round' }),
      // Stations as dots of one path each: a line of no length with round ends.
      ...([[r, paint], [r * 0.5, 'tile']] as const).slice(options.band ? 1 : 0).map(([radius, paint]) =>
        path(stations.flatMap(station => [['M', ...place(station)], ['L', ...place(station)]] as ['M' | 'L', number, number][]), { stroke: radius * 2, paint, cap: 'round' })),
    ], { opacity: quiet(f) }),
    ...(options.band
      ? layers.flatMap(({ paint, edge }) => edges.map((pair, i) => group([path(commands(points(pair)), { stroke: 4 + edge * 2, paint, cap: 'round' })], { opacity: markOf(f, 'e', i) })))
      // Track meets only under a station, so its two layers can sit together between the stations' two.
      : [
        ...stations.map(station => stop(layers[0], place(station), r, mark(station))),
        ...edges.map((pair, i) => group(layers.map(({ paint, edge }) => path(commands(points(pair)), { stroke: 4 + edge * 2, paint })), { opacity: markOf(f, 'e', i) })),
        ...stations.map(station => stop(layers[1], place(station), r, mark(station))),
      ]),
    ...(options.named ? labels(code, shape, width, height) : []).flatMap(label => {
      const words = (paint: string, weight?: 'medium' | 'semibold') => sceneText([Math.round(label.at[0]), Math.round(label.at[1])], label.text, label.size, paint, { ...(label.anchor ? { anchor: label.anchor } : {}), ...(weight ? { weight } : {}) })
      if (!label.code) return [words('ink', 'medium')]
      const on = mark(label.code)
      return [group([words('secondary')], { opacity: sub(1, min(on, 1)) }), group([words('ink', 'semibold')], { opacity: min(on, 1) })]
    }),
  ], { equivalent: f('stations'), ...(options.band ? {} : { paints: stopPaint(r) }) }), frame({ width, height }), scaleToFill({ min: 0.5, max: 3 }))
}

// ── The station list ────────────────────────────────────────────────────────────────────────────────────────────────

/** How far a row's track runs into the next, so no gap shows between them at an uneven zoom. */
const lap = 1
/** The track beside one row of the station list: plain or affected above, below and at the station. East West's has room for its branch. */
export function rail(branch: boolean, f: Field, item: Readonly<Record<string, WidgetRef>>): WidgetNode {
  const height = 27, x = 8, m = height / 2, bx = 26, width = branch ? 34 : 16
  const top = 0, foot = height + lap
  const some = (field: string, value: number) => select(compare('gte', item[field]!, 1), value, 0), bad = (field: string, value = 1) => select(compare('eq', item[field]!, 2), value, 0)
  const curve = (stroke: number, paint: string) => path([['M', x, m], ['C', x + 12, m, bx, m + 4, bx, foot]], { stroke, paint, cap: 'butt' })
  const tracks: [string, number, number, number][] = [['up', x, top, m + lap], ['down', x, m, foot], ...(branch ? [['branchUp', bx, top, m + lap], ['branchDown', bx, m, foot]] as [string, number, number, number][] : [])]
  const dots: [string, number][] = [['dot', x], ...(branch ? [['branchDot', bx]] as [string, number][] : [])]
  // Dimmed track is see-through, so an overlap would show: there it only just touches.
  const end = select(f('located'), height + 0.2, foot)
  const plain = (paint: string) => [
    ...(branch ? [group([curve(5, paint)], { opacity: some('fork', 1) })] : []),
    ...tracks.map(([field, x, from, to]) => line(x, from, x, to === foot ? end : to, some(field, 5), paint, { cap: 'butt' })), ...dots.map(([field, x]) => circle([x, m], some(field, 6.5), paint)),
  ]
  const track = modify(scene([width, foot], [
    // One drawing for all the lines: each colour shows for its own.
    group([
      ...(branch ? plain('EWL') : tints.flatMap((paint, i) => paint === 'EWL' ? [] : [group(plain(paint), { opacity: select(compare('eq', f('tint'), i), 1, 0) })])),
      ...dots.map(([field, x]) => circle([x, m], some(field, 3.4), 'tile')),
    ], { opacity: quiet(f) }),
    // What is affected, bottom up: under the station, its track, over the station.
    ...dots.map(([field, x]) => circle([x, m], bad(field, 7.5), 'black')),
    ...(branch ? [group(layers.map(({ paint, edge }) => curve(5 + edge * 2, paint)), { opacity: bad('fork') })] : []),
    // The dark edge starts a little lower than the yellow, or it would show through where two rows meet.
    ...tracks.map(([field, x, from, to]) => group(layers.map(({ paint, edge }) => line(x, from || edge * 0.8, x, to, 5 + edge * 2, paint, { cap: 'butt' })), { opacity: bad(field) })),
    ...dots.map(([field, x]) => group([circle([x, m], 6.5, 'warning'), circle([x, m], 3, 'black')], { opacity: bad(field) })),
  ], { equivalent: item.name! }), frame({ width, height: foot }))
  // Laid over a blank of the row's own height, as a drawing cuts off what leaves it.
  return modify(scene([width, height], [circle([0, 0], 0, 'tile')], { equivalent: 'Track' }), frame({ width, height }), overlay(track, 'topStart', 0))
}
