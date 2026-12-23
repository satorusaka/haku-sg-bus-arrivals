import { defineExtension } from 'haku-sdk/extension'
import { arrivals } from './src/capability.ts'
import departuresWidget from './src/departures.ts'
import favouritesWidget from './src/favourites.ts'
import arrivalsWidget from './src/index.ts'

export default defineExtension({
  id: 'satorusaka.sgbus',
  title: 'Singapore bus arrivals',
  description: 'Live arrival times for the bus stops you choose, from LTA DataMall.',
  icon: 'directions_bus',
  iconFile: 'icon.png',
  repository: 'satorusaka/haku-sg-bus-arrivals',
  version: '2.6.0',
  widgets: [arrivalsWidget, departuresWidget, favouritesWidget],
  capabilities: [arrivals],
  // The integration's Settings tab (2.3.0): the key, a location to sort stops by, and the stops, which the module
  // searches. A new connection has no stops.
  settings: [
    { key: 'accountKey', label: 'Account key', section: 'LTA DataMall', type: 'text', secret: true, required: true, maxLength: 64 },
    { key: 'place', label: 'Location', section: 'Location', type: 'location', required: false, maxLength: 128 },
    { key: 'stops', label: 'Bus stops', type: 'choices', maxItems: 30, placeholder: 'Add a bus stop by name or code', required: false, maxLength: 256 },
  ],
  // What the module may do (ADR-041). Haku runs it in its sandbox, so a household has nothing else to run: Studio shows
  // these to the Owner before install. The key goes only to LTA DataMall.
  runtime: {
    module: 'runtime/module.mjs',
    refreshSeconds: 30,
    network: [{ host: 'datamall2.mytransport.sg', purpose: 'Bus arrival times, stops and routes from LTA DataMall' }],
    location: { precision: 'precise', purpose: 'Sorts bus stops by distance from the location you choose' },
    sendTo: { accountKey: ['datamall2.mytransport.sg'] },
    storageBytes: 2 * 1024 * 1024,
    actions: false,
  },
})
