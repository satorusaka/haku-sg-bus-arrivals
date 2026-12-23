// Favourite buses (2.2.0): only the services the Owner stars on the tile, each as a small next bus.
import { fitList, frame, level, modify, padding, preview, stack, text, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode } from 'haku-sdk/widgets'
import {
  a, after, column, destination, destinationLine, favourite, grow, header, meter, minutes, noTime, ok, palette, sample, sampleSettings, serviceNo,
  settings, type,
} from './parts.ts'
import type { Service } from './parts.ts'

const services = a.field('services')
const noFavourites = (words: string, size = 13) => level(text(words, 'label', { ...type(size), lines: 3 }), 'tertiary')

/** One favourite: number and minutes, then where it goes with its crowding (two lines), or all on one wide line. */
function mini(s: Service, wide: boolean, size = 24): WidgetNode {
  if (!wide) {
    return stack({ axis: 'vertical', align: 'stretch', gap: 2 },
      stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 8, fill: true }, ...serviceNo(s, size), ...minutes(s, size, 'regular', 'm'), ...noTime(s, size - 4)),
      stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 6, fill: true }, grow(...destination(s, 11)), ...meter(s, 8)))
  }
  return stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 10, fill: true },
    modify(stack({ axis: 'horizontal', gap: 0 }, ...serviceNo(s, 28)), frame({ width: 62 })),
    // Stretched into the space the number and minutes leave, so a long destination ends there instead of running
    // under the minutes. Crowding and the bus after only: the deck didn't fit beside them.
    grow(stack({ axis: 'vertical', align: 'stretch', gap: 2, fill: true }, destinationLine(s, 14),
      stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 7 }, ...meter(s, 10), after(s, 11, 12)))),
    // Minutes right-aligned in a fixed column, so "Arr" and "14 m" end at the same edge on every row.
    modify(stack({ axis: 'horizontal', justify: 'end', align: 'center', gap: 0, fill: true }, ...minutes(s, 28, 'regular', 'm'), ...noTime(s, 24)), frame({ width: 58 })),
  )
}

/** Favourites that don't fit loop upward like the marquee; under reduced motion, as many as fit and "N more". */
const favourites = (wide: boolean, size = 24) => fitList(services, {
  limit: 36, filter: item => [favourite(item)], overflow: 'scroll',
  row: item => modify(column(0, mini(item, wide, size)), padding({ horizontal: 0, vertical: 2 })),
  remainderNoun: { one: 'favourite', other: 'favourites' },
  empty: noFavourites('Add favourite services in the widget settings'),
})

/** 2x1: the soonest favourite alone, centred. */
const single = stack({ axis: 'vertical', align: 'stretch', justify: 'center', gap: 0, fill: true },
  stack({ axis: 'vertical', align: 'stretch', gap: 0 }, fitList(services, {
    limit: 1, remainder: false, filter: item => [favourite(item)], row: item => column(0, mini(item, false)),
    empty: noFavourites('No favourites set', 11),
  })))

const base = widget('satorusaka.sgbus.favourites', '2.5.0', 'Favourite buses', [a], {
  '2x1': { root: single, padding: 'tight' },
  // Ranges (2.4.0, Haku doc 36): narrow tiles 2 to 3 wide, wide rows from 4.
  '2x2..3x8': column(6, header('none'), favourites(false, 20)),
  '4x2..8x8': column(8, header(), favourites(true)),
}, settings, palette)

export default preview(base, { reports: { arrivals: sample() }, settings: sampleSettings })
