// Bus departures (2.2.0): the board without its hero, every service in service-number order, one per line. Favourite
// services carry a gold star and are pinned to the top in their time order.
import { preview, widget } from 'haku-sdk/widgets'
import { a, column, header, list, palette, sample, sampleSettings, settings } from './parts.ts'

// In service-number order, so the looping list rarely reorders as times change; favourites still pinned on top.
const services = a.field('byNumber')

const base = widget('satorusaka.sgbus.departures', '2.5.1', 'Bus departures', [a], {
  // Ranges (2.4.0, Haku doc 36): narrow tiles 2 to 3 wide, wide ones from 4, larger type from four rows.
  '2x2..3x8': column(6, header('none'), list(services, { short: true, pin: true, scroll: true })),
  '4x2..8x3': column(6, header(), list(services, { then: true, pin: true, scroll: true })),
  '4x4..8x8': column(8, header(), list(services, { then: true, pin: true, scroll: true, size: 14, air: 3 })),
}, settings, palette)

export default preview(base, { reports: { arrivals: sample() }, settings: sampleSettings })
