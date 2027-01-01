import { concat, defineComplication, fmt, iconWhen, input, pick, setting, textSetting } from 'haku-sdk/widgets'
import type { WidgetPredicate } from 'haku-sdk/widgets'
import { lineReport, readAlerts, trainsReport } from '../runtime/trains.ts'
import { arrivals, trainLineMap, trains as trainsCapability } from './capability.ts'
import { busIcons, sample } from './parts.ts'
import { sampleAlerts, sampleNow } from './train-parts.ts'

// The soonest bus at the stop, or the soonest of the services someone types, such as "858, 85".
const stop = input('arrivals', arrivals.name)
const busSettings = { services: textSetting('Only these buses', '', { maxLength: 80 }) }
const wanted = setting(busSettings, 'services')
const next = pick('next', stop.field('services'), (item): WidgetPredicate[] => [
  { field: item.next!, present: true }, { any: [{ field: wanted, equals: '' }, { field: item.no!, among: wanted }] },
])
const { no, next: at } = next.item
const some = [{ field: next.count, above: 0 }]
const wait = fmt.until(at!, { zero: 'Arr' })

const nextBus = defineComplication({
  key: 'satorusaka.sgbus.next-bus-reading', release: '1.1.0', title: 'Next bus', shape: 'inline', inputs: [stop], settings: busSettings, picks: [next],
  content: {
    icon: busIcons.single, text: fmt.when(some, concat(no!, ' · ', wait), 'No bus times'), label: stop.field('stop.name'),
    spoken: fmt.when(some, concat('Bus ', no!, ' at ', stop.field('stop.name'), ': ', wait), 'No bus times'), short: 'Next bus',
  },
  preview: { at: '2026-12-12T18:07:30', zone: 'Asia/Singapore', reports: { arrivals: sample() } },
})

const network = input('trains', trainsCapability.name)
const state = network.field('state')
const alert = (key: string) => network.field(`alert.${key}`)
const running = [{ field: state, equals: 'ok' }]
// LTA's advisories may name no line.
const trouble = fmt.when([{ field: alert('code'), present: true }], concat(alert('code'), ' ', alert('short')), alert('short'))

const trains = defineComplication({
  key: 'satorusaka.sgbus.trains-reading', release: '1.0.0', title: 'Train status', shape: 'inline', inputs: [network],
  content: {
    icon: iconWhen(running, 'train', 'warning'), text: fmt.when(running, 'All normal', trouble), label: 'Trains',
    spoken: concat('Trains: ', fmt.when(running, 'all normal', trouble)), short: 'Trains',
  },
  preview: { at: '2026-12-12T18:09:30', zone: 'Asia/Singapore', reports: { trains: trainsReport(readAlerts(sampleAlerts.normal, sampleNow), sampleNow) } },
})

const line = input('line', trainLineMap.name)
const trainLine = defineComplication({
  key: 'satorusaka.sgbus.train-line-reading', release: '1.0.0', title: 'Train line', shape: 'inline', inputs: [line],
  content: {
    icon: iconWhen([{ field: line.field('status'), equals: 'ok' }], 'train', 'warning'), text: line.field('short'), label: line.field('name'),
    spoken: concat(line.field('name'), ': ', line.field('short')), short: 'Train line',
  },
  preview: { at: '2026-12-12T18:09:30', zone: 'Asia/Singapore', reports: { line: lineReport('NEL', readAlerts(sampleAlerts.northEast, sampleNow), sampleNow)! } },
})

export const complications = [nextBus, trains, trainLine]
