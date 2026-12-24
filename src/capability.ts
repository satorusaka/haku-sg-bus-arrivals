// The capabilities the runtime module reports, as LTA DataMall gives them: one bus stop's next buses, all the train lines,
// and one train line. Haku registers them from the release's capability files, which `haku build` writes from these objects.

import { markAt, maxDrawn, tints } from '../runtime/lines.ts'
import { listRows, tallRows } from '../runtime/trains.ts'

const instant = (nullable = false) => ({ type: 'string' as const, maxLength: 32, nullable })

/** One service at the stop. */
const service = {
  type: 'object' as const,
  required: ['no', 'destination', 'loop', 'status', 'next', 'nextLive', 'load', 'deck', 'then', 'thenLive', 'lastBus'],
  properties: {
    no: { type: 'string' as const, maxLength: 5 },
    /** Where the bus goes. For a loop service, where it turns back. */
    destination: { type: 'string' as const, maxLength: 64 },
    loop: { type: 'boolean' as const },
    /** ok: a next bus is known. noEstimate: in operation with no estimate. notInOperation: outside its hours. */
    status: { type: 'string' as const, maxLength: 16, enum: ['ok', 'noEstimate', 'notInOperation'] },
    /** When the next bus arrives (ISO 8601). The display counts it down. */
    next: instant(true),
    /** True when the time comes from the bus's GPS, false when from the timetable. */
    nextLive: { type: 'boolean' as const },
    load: { type: 'string' as const, maxLength: 8, enum: ['seats', 'standing', 'full'], nullable: true },
    deck: { type: 'string' as const, maxLength: 16, enum: ['Single deck', 'Double deck', 'Bendy'], nullable: true },
    /** The bus after it. */
    then: instant(true),
    thenLive: { type: 'boolean' as const },
    /** The next bus is the service's last today. */
    lastBus: { type: 'boolean' as const },
  },
}

/**
 * Services with a next bus come first, soonest first; services with no time follow. `first` is the soonest service (the
 * board's hero) and `later` the rest in the same order, so a widget lists them without arithmetic; `services` is all of
 * them, first included, for the lists with no hero; `byNumber` is the same services in service-number order (2, 9, 10,
 * 10e, 155), so a list that loops reorders rarely; `serviceNumbers` lists their numbers for the Favourites setting.
 */
export const arrivals = {
  name: 'satorusaka.sgbus.arrivals.v1',
  report: {
    type: 'object' as const,
    required: ['stop', 'first', 'later', 'services', 'byNumber', 'serviceNumbers', 'updatedAt'],
    properties: {
      stop: {
        type: 'object' as const, required: ['code', 'name'],
        properties: {
          code: { type: 'string' as const, maxLength: 5 },
          name: { type: 'string' as const, maxLength: 64 },
          road: { type: 'string' as const, maxLength: 64, nullable: true },
        },
      },
      first: { ...service, nullable: true },
      later: { type: 'array' as const, maxItems: 35, items: service },
      services: { type: 'array' as const, maxItems: 36, items: service },
      byNumber: { type: 'array' as const, maxItems: 36, items: service },
      /** Every service number at the stop, in number order: what a widget's Favourites setting picks from (2.3.0). */
      serviceNumbers: { type: 'array' as const, maxItems: 36, items: { type: 'string' as const, maxLength: 5 } },
      updatedAt: { type: 'string' as const, maxLength: 32 },
    },
  },
  actions: {},
}

const word = (maxLength: number, nullable = false) => ({ type: 'string' as const, maxLength, nullable })
const flag = { type: 'boolean' as const }
/** ok: no alert. notice: an advisory with no delay in it. delay: slower than usual. down: a disruption, or no service. */
const status = { type: 'string' as const, maxLength: 8, enum: ['ok', 'notice', 'delay', 'down'] }
const trainLine = {
  type: 'object' as const,
  required: ['code', 'name', 'status', 'short', 'detail'],
  /** short: "Normal", "+15 min" or "No service". detail: where, such as "Boon Keng → Dhoby Ghaut". */
  properties: { code: word(4), name: word(32), status, short: word(12), detail: word(80, true) },
}

/** All nine MRT and LRT lines, and the worst alert: from LTA DataMall's Train Service Alerts. */
export const trains = {
  name: 'satorusaka.sgbus.trains.v1',
  report: {
    type: 'object' as const,
    required: ['state', 'count', 'more', 'lines', 'others', 'alert', 'updatedAt'],
    properties: {
      /** The worst line's status. */
      state: status,
      /** Lines with an alert, and the ones after the worst as words: "+2 lines". */
      count: { type: 'integer' as const, minimum: 0, maximum: 9 },
      more: word(16, true),
      lines: { type: 'array' as const, maxItems: 9, items: trainLine },
      /** The other lines with an alert, worst first. */
      others: { type: 'array' as const, maxItems: 8, items: trainLine },
      alert: {
        type: 'object' as const, nullable: true,
        required: ['code', 'name', 'status', 'big', 'unit', 'short', 'stretch', 'towards', 'cause', 'since', 'bus', 'shuttle', 'message'],
        properties: {
          /** Null when LTA's advisory names no line. */
          code: word(4, true), name: word(32), status, big: word(16), unit: word(4, true), short: word(12), stretch: word(80, true),
          towards: word(32, true), cause: word(60, true), since: instant(true), bus: flag, shuttle: flag, message: word(400, true),
        },
      },
      updatedAt: { type: 'string' as const, maxLength: 32 },
    },
  },
  actions: {},
}

const level = (maximum: number) => ({ type: 'integer' as const, minimum: 0, maximum })
const position = { type: 'integer' as const, minimum: -1, maximum: 40 }
const marks = Object.fromEntries(Array.from({ length: maxDrawn / 12 }, (_, group) => {
  const properties = Object.fromEntries(Array.from({ length: 12 }, (_, i) => group * 12 + i).flatMap(i => [
    [markAt('s', i)[1], { type: 'number' as const, minimum: 0, maximum: 2 }], [markAt('e', i)[1], level(1)],
  ]))
  return [`g${group}`, { type: 'object' as const, required: Object.keys(properties), properties }]
}))
/** Rows of the station list, `Row` in runtime/trains.ts. */
const stationList = (maxItems: number) => ({
  type: 'array' as const, maxItems,
  items: {
    type: 'object' as const, required: ['name', 'code', 'tone', 'up', 'down', 'dot', 'fork', 'branchUp', 'branchDown', 'branchDot'],
    properties: {
      name: word(64), code: word(4, true), tone: { type: 'string' as const, maxLength: 8, enum: ['normal', 'affected', 'quiet', 'fold'] },
      up: level(2), down: level(2), dot: level(2), fork: level(2), branchUp: level(2), branchDown: level(2), branchDot: level(2),
    },
  },
})
/** One line with what its map needs: where the trouble is on the drawn track, and the stations that matter as rows. */
export const trainLineMap = {
  name: 'satorusaka.sgbus.train-line.v1',
  report: {
    type: 'object' as const,
    required: ['code', 'name', 'status', 'word', 'short', 'from', 'to', 'toName', 'stretch', 'between', 'since', 'bus', 'shuttle', 'message', 'loop', 'stations', 'first', 'last', 'located', 'spans', 'marks', 'tint', 'rows', 'tallRows', 'updatedAt'],
    properties: {
      code: word(4), name: word(32), status, word: word(12), short: word(12),
      /** The affected stretch: "Bishan", "→ Woodlands", "Woodlands", "Bishan → Woodlands" and "7 stops between". */
      from: word(32, true), to: word(36, true), toName: word(32, true), stretch: word(80, true), between: word(24, true),
      since: instant(true), bus: flag, shuttle: flag, message: word(400, true),
      /** Drawn by hand, with no station list. */
      loop: flag,
      stations: word(16), first: word(32), last: word(32),
      /** Whether the alert says which stations are affected. */
      located: flag,
      /** On a straight line: up to two affected stretches as positions along the track, -1 for none. */
      spans: { type: 'object' as const, required: ['a0', 'a1', 'b0', 'b1'], properties: { a0: position, a1: position, b0: position, b1: position } },
      /** On a line drawn by hand (`drawn` in runtime/lines.ts): each station's size (0 fine, 1 affected, larger
       * where the stretch ends) and track (0 or 1). */
      marks: {
        type: 'object' as const, required: Object.keys(marks), properties: marks,
      },
      /** The line's colour, a place in `tints`. */
      tint: level(tints.length - 1),
      /** The station list on a straight line, and a taller one for every line. */
      rows: stationList(listRows), tallRows: stationList(tallRows),
      updatedAt: { type: 'string' as const, maxLength: 32 },
    },
  },
  actions: {},
}
