// Singapore bus arrivals for Haku: the departures board (direction D, Platform focus, in docs/PLAN.md),
// refined 17 Dec 2026: a "Next bus" label, segment meters for how crowded each bus is, the bus after as a bare number,
// and icons in place of words (loop, last bus, no estimate, not in operation). From 2.2.0 favourite services carry a
// gold star, and the small 2x1 and 2x2 sizes moved to the Favourite buses and Bus departures widgets.
// The runtime module in runtime/ reports the capability in capability.ts. Build the release files with `npm run build`.
import { icon, level, preview, rule, stack, text, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetRef } from 'haku-sdk/widgets'
import {
  a, after, at, column, destinationLine, grow, header, is, list, meter, minutes, nextLabel, noTime, numbered, ok, palette, sample,
  sampleSettings, settings, type,
} from './parts.ts'

const first = at('first')

function hero(deck = false, labelled = true): WidgetNode {
  const s = first
  const quiet = (words: WidgetRef | string) => level(text(words, 'label', { ...type(11), lines: 1, numerals: 'proportional' }), 'secondary')
  // Load, deck and last bus right under the destination; a bigger number spans both lines, the minutes and the bus
  // after stack on the right.
  const details = stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 7 },
    ...meter(s, 11),
    ...(deck ? [when(quiet(s.deck), ok(s), { field: s.deck, present: true })] : []),
    when(stack({ axis: 'horizontal', align: 'center', gap: 3 },
      level(icon('bedtime', 'Last bus', 13), 'secondary'), quiet('Last bus')), ok(s), is(s.lastBus, true)),
  )
  return stack({ axis: 'vertical', align: 'stretch', gap: 1 },
    ...(labelled ? [nextLabel] : []),
    stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 10, fill: true },
      numbered(s, 40),
      // Stretched, so a long destination gets the space left by the number and minutes and loops inside it.
      // Loop or not, load and deck stay right under the destination (destinationLine keeps a loop from growing tall).
      grow(stack({ axis: 'vertical', align: 'stretch', justify: 'center', gap: 4, fill: true }, destinationLine(s, 16), details)),
      stack({ axis: 'vertical', align: 'end', justify: 'center', gap: 1 }, ...minutes(s, 32, 'regular'), ...noTime(s, 28), after(s, 13))),
  )
}

const board = (options: { then?: boolean } = {}) => list(a.field('later'), { ...options, empty: 'No other services' })

const base = widget('satorusaka.sgbus.arrivals', '2.5.1', 'Bus arrivals', [a], {
  // Ranges (2.4.0, Haku doc 36): every size from 4×2 up, the board showing as many services as fit.
  '4x2..8x2': column(6, header('label'), hero(false, false), rule(), board({ then: true })),
  '4x3..5x8': column(8, header(), hero(), rule(), board({ then: true })),
  '6x3..8x8': column(8, header(), hero(true), rule(), board({ then: true })),
}, settings, palette)

export default preview(base, { reports: { arrivals: sample() }, settings: sampleSettings })
