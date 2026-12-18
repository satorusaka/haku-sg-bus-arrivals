// The capability the runtime module reports: one bus stop's next buses, as LTA DataMall gives them. Haku registers it
// from the release's capability file, which build-release.mjs writes from this object.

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
