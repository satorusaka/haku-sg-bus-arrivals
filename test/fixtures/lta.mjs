// Made-up LTA DataMall data in the shapes the API guide (v6.11) shows. Stop 83139 and services 15 and 155 follow the
// guide's own BusArrival example; the rest is invented. No account key appears anywhere in these tests.
const bus = (origin, destination, at, extra = {}) => ({
  OriginCode: origin, DestinationCode: destination, EstimatedArrival: at, Monitored: 1, Latitude: '1.3', Longitude: '103.9',
  VisitNumber: '1', Load: 'SEA', Feature: 'WAB', Type: 'SD', ...extra,
})
const none = { OriginCode: '', DestinationCode: '', EstimatedArrival: '', Monitored: 0, Latitude: '', Longitude: '', VisitNumber: '', Load: '', Feature: '', Type: '' }

/** Wednesday 14 Aug 2024, 4:40 PM in Singapore. */
export const now = new Date('2024-08-14T16:40:00+08:00')

export const stops = [
  { BusStopCode: '83139', RoadName: 'Upp Changi Rd', Description: 'Blk 101', Latitude: 1.3245, Longitude: 103.9034 },
  { BusStopCode: '83131', RoadName: 'Upp Changi Rd', Description: 'Opp Blk 101', Latitude: 1.3250, Longitude: 103.9040 },
  { BusStopCode: '84009', RoadName: 'Bedok North Dr', Description: 'Bedok Int', Latitude: 1.3245, Longitude: 103.9300 },
  { BusStopCode: '82009', RoadName: 'Eunos Cres', Description: 'Eunos Int', Latitude: 1.3197, Longitude: 103.9026 },
  { BusStopCode: '52009', RoadName: 'Toa Payoh Lor 6', Description: 'Toa Payoh Int', Latitude: 1.3326, Longitude: 103.8474 },
  { BusStopCode: '00000', RoadName: '', Description: 'No location', Latitude: 0, Longitude: 0 },
]

export const services = [
  { ServiceNo: '15', Operator: 'GAS', Direction: 1, OriginCode: '82009', DestinationCode: '82009', LoopDesc: 'Pasir Ris Dr 1' },
  { ServiceNo: '155', Operator: 'SBST', Direction: 1, OriginCode: '52009', DestinationCode: '84009', LoopDesc: '' },
  { ServiceNo: '155', Operator: 'SBST', Direction: 2, OriginCode: '84009', DestinationCode: '52009', LoopDesc: '' },
  { ServiceNo: '854', Operator: 'SBST', Direction: 1, OriginCode: '84009', DestinationCode: '52009', LoopDesc: '' },
  { ServiceNo: '9', Operator: 'SBST', Direction: 1, OriginCode: '84009', DestinationCode: '82009', LoopDesc: '' },
  { ServiceNo: '2', Operator: 'GAS', Direction: 1, OriginCode: '82009', DestinationCode: '84009', LoopDesc: '' },
]

const route = (no, direction, hours) => ({ ServiceNo: no, Operator: 'SBST', Direction: direction, StopSequence: 5, BusStopCode: '83139', Distance: 3.1, ...hours })
const allDay = { WD_FirstBus: '0530', WD_LastBus: '0030', SAT_FirstBus: '0530', SAT_LastBus: '0030', SUN_FirstBus: '0600', SUN_LastBus: '0030' }
export const routes = [
  route('15', 1, allDay),
  route('155', 1, allDay),
  // Runs, but LTA has no estimate for it right now.
  route('854', 1, allDay),
  // A peak-hour service that stops at 9 AM.
  route('9', 1, { WD_FirstBus: '0630', WD_LastBus: '0900', SAT_FirstBus: '-', SAT_LastBus: '-', SUN_FirstBus: '-', SUN_LastBus: '-' }),
  // Its last bus is at 4:52 PM today.
  route('2', 1, { ...allDay, WD_LastBus: '1652' }),
  { ...route('155', 1, allDay), BusStopCode: '84009' },
]

/** BusArrival v3 for 83139 at `now`. */
export const arrival = {
  'odata.metadata': 'https://datamall2.mytransport.sg/ltaodataservice/v3/BusArrival',
  BusStopCode: '83139',
  Services: [
    { ServiceNo: '155', Operator: 'SBST',
      NextBus: bus('52009', '84009', '2024-08-14T16:45:23+08:00', { Type: 'DD', Load: 'SDA' }),
      NextBus2: bus('52009', '84009', '2024-08-14T17:01:38+08:00'),
      NextBus3: bus('52009', '84009', '2024-08-14T17:12:38+08:00') },
    { ServiceNo: '15', Operator: 'GAS',
      NextBus: bus('82009', '82009', '2024-08-14T16:40:40+08:00', { Load: 'LSD' }),
      NextBus2: bus('82009', '82009', '2024-08-14T16:55:22+08:00', { Monitored: 0, Latitude: '0.0', Longitude: '0.0' }),
      NextBus3: none },
    { ServiceNo: '2', Operator: 'GAS',
      NextBus: bus('82009', '84009', '2024-08-14T16:50:10+08:00', { Monitored: 0, Latitude: '0.0', Longitude: '0.0' }),
      NextBus2: none, NextBus3: none },
  ],
}

/** A fake LTA client over these fixtures, counting calls. `rejectKey` answers as LTA does to a key it doesn't know. */
export function fakeLta({ rejectKey = null } = {}) {
  const calls = []
  const check = (what, key) => {
    calls.push({ what, key })
    if (key === rejectKey) {
      const error = new Error('LTA DataMall answered 401')
      error.status = 401
      Object.defineProperty(error, 'rejectedKey', { value: true })
      return Promise.reject(error)
    }
  }
  return {
    calls,
    arrivals: async (code, key) => { await check('arrivals', key); return code === '83139' ? arrival : { BusStopCode: code, Services: [] } },
    stops: async key => { await check('stops', key); return stops },
    routes: async key => { await check('routes', key); return routes },
    services: async key => { await check('services', key); return services },
  }
}
