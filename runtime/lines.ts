// Singapore's nine MRT and LRT lines: every open station in track order, and how each line's stations connect. LTA's
// alerts name stations by code only, so the names and the order ship here. Stations as of 26 December 2026, when Xilin,
// Bedok South and Sungei Bedok open; Bukit Brown (CC18), Mount Pleasant (TE10) and Marina South (TE21) aren't open.

export type Station = { code: string; name: string }
export type Line = {
  code: string
  name: string
  /** straight: drawn as one track (East West has the Changi branch on it). loop: drawn by hand, in src/line-shapes.ts. */
  shape: 'straight' | 'loop'
  stations: Station[]
  /** Interchanges the station list names while all is normal. */
  key: string[]
  /** Track between neighbouring stations. */
  edges: [string, string][]
}

const stations = (list: string): Station[] => list.split('; ').map(entry => {
  const space = entry.indexOf(' ')
  return { code: entry.slice(0, space), name: entry.slice(space + 1) }
})
/** Neighbours along a list of codes, closed into a loop or not. */
const chain = (codes: string[], closed = false): [string, string][] =>
  codes.flatMap((code, i): [string, string][] => i + 1 < codes.length ? [[code, codes[i + 1]!]] : closed ? [[code, codes[0]!]] : [])
const codesOf = (list: Station[], prefix = '') => list.map(station => station.code).filter(code => code.startsWith(prefix))

const NSL = stations('NS1 Jurong East; NS2 Bukit Batok; NS3 Bukit Gombak; NS4 Choa Chu Kang; NS5 Yew Tee; NS7 Kranji; '
  + 'NS8 Marsiling; NS9 Woodlands; NS10 Admiralty; NS11 Sembawang; NS12 Canberra; NS13 Yishun; NS14 Khatib; '
  + 'NS15 Yio Chu Kang; NS16 Ang Mo Kio; NS17 Bishan; NS18 Braddell; NS19 Toa Payoh; NS20 Novena; NS21 Newton; '
  + 'NS22 Orchard; NS23 Somerset; NS24 Dhoby Ghaut; NS25 City Hall; NS26 Raffles Place; NS27 Marina Bay; '
  + 'NS28 Marina South Pier')
const EWL = stations('EW33 Tuas Link; EW32 Tuas West Road; EW31 Tuas Crescent; EW30 Gul Circle; EW29 Joo Koon; EW28 Pioneer; '
  + 'EW27 Boon Lay; EW26 Lakeside; EW25 Chinese Garden; EW24 Jurong East; EW23 Clementi; EW22 Dover; '
  + 'EW21 Buona Vista; EW20 Commonwealth; EW19 Queenstown; EW18 Redhill; EW17 Tiong Bahru; EW16 Outram Park; '
  + 'EW15 Tanjong Pagar; EW14 Raffles Place; EW13 City Hall; EW12 Bugis; EW11 Lavender; EW10 Kallang; '
  + 'EW9 Aljunied; EW8 Paya Lebar; EW7 Eunos; EW6 Kembangan; EW5 Bedok; EW4 Tanah Merah; EW3 Simei; '
  + 'EW2 Tampines; EW1 Pasir Ris; CG1 Expo; CG2 Changi Airport')
const NEL = stations('NE1 HarbourFront; NE3 Outram Park; NE4 Chinatown; NE5 Clarke Quay; NE6 Dhoby Ghaut; NE7 Little India; '
  + 'NE8 Farrer Park; NE9 Boon Keng; NE10 Potong Pasir; NE11 Woodleigh; NE12 Serangoon; NE13 Kovan; '
  + 'NE14 Hougang; NE15 Buangkok; NE16 Sengkang; NE17 Punggol; NE18 Punggol Coast')
const CCL = stations('CC1 Dhoby Ghaut; CC2 Bras Basah; CC3 Esplanade; CC4 Promenade; CC5 Nicoll Highway; CC6 Stadium; '
  + 'CC7 Mountbatten; CC8 Dakota; CC9 Paya Lebar; CC10 MacPherson; CC11 Tai Seng; CC12 Bartley; CC13 Serangoon; '
  + 'CC14 Lorong Chuan; CC15 Bishan; CC16 Marymount; CC17 Caldecott; CC19 Botanic Gardens; CC20 Farrer Road; '
  + 'CC21 Holland Village; CC22 Buona Vista; CC23 one-north; CC24 Kent Ridge; CC25 Haw Par Villa; '
  + 'CC26 Pasir Panjang; CC27 Labrador Park; CC28 Telok Blangah; CC29 HarbourFront; CC30 Keppel; '
  + 'CC31 Cantonment; CC32 Prince Edward Road; CC33 Marina Bay; CC34 Bayfront')
const DTL = stations('DT1 Bukit Panjang; DT2 Cashew; DT3 Hillview; DT4 Hume; DT5 Beauty World; DT6 King Albert Park; '
  + 'DT7 Sixth Avenue; DT8 Tan Kah Kee; DT9 Botanic Gardens; DT10 Stevens; DT11 Newton; DT12 Little India; '
  + 'DT13 Rochor; DT14 Bugis; DT15 Promenade; DT16 Bayfront; DT17 Downtown; DT18 Telok Ayer; DT19 Chinatown; '
  + 'DT20 Fort Canning; DT21 Bencoolen; DT22 Jalan Besar; DT23 Bendemeer; DT24 Geylang Bahru; DT25 Mattar; '
  + 'DT26 MacPherson; DT27 Ubi; DT28 Kaki Bukit; DT29 Bedok North; DT30 Bedok Reservoir; DT31 Tampines West; '
  + 'DT32 Tampines; DT33 Tampines East; DT34 Upper Changi; DT35 Expo; DT36 Xilin; DT37 Sungei Bedok')
const TEL = stations('TE1 Woodlands North; TE2 Woodlands; TE3 Woodlands South; TE4 Springleaf; TE5 Lentor; TE6 Mayflower; '
  + 'TE7 Bright Hill; TE8 Upper Thomson; TE9 Caldecott; TE11 Stevens; TE12 Napier; TE13 Orchard Boulevard; '
  + 'TE14 Orchard; TE15 Great World; TE16 Havelock; TE17 Outram Park; TE18 Maxwell; TE19 Shenton Way; '
  + 'TE20 Marina Bay; TE22 Gardens by the Bay; TE23 Tanjong Rhu; TE24 Katong Park; TE25 Tanjong Katong; '
  + 'TE26 Marine Parade; TE27 Marine Terrace; TE28 Siglap; TE29 Bayshore; TE30 Bedok South; TE31 Sungei Bedok')
const BPL = stations('BP1 Choa Chu Kang; BP2 South View; BP3 Keat Hong; BP4 Teck Whye; BP5 Phoenix; BP6 Bukit Panjang; '
  + 'BP7 Petir; BP8 Pending; BP9 Bangkit; BP10 Fajar; BP11 Segar; BP12 Jelapang; BP13 Senja')
const SKL = stations('STC Sengkang; SW1 Cheng Lim; SW2 Farmway; SW3 Kupang; SW4 Thanggam; SW5 Fernvale; SW6 Layar; SW7 Tongkang; '
  + 'SW8 Renjong; SE1 Compassvale; SE2 Rumbia; SE3 Bakau; SE4 Kangkar; SE5 Ranggung')
const PGL = stations('PTC Punggol; PW1 Sam Kee; PW2 Teck Lee; PW3 Punggol Point; PW4 Samudera; PW5 Nibong; PW6 Sumang; '
  + 'PW7 Soo Teck; PE1 Cove; PE2 Meridian; PE3 Coral Edge; PE4 Riviera; PE5 Kadaloor; PE6 Oasis; PE7 Damai')

export const lines: Line[] = [
  { code: 'NSL', name: 'North South', shape: 'straight', stations: NSL, key: ['NS9', 'NS24'], edges: chain(codesOf(NSL)) },
  { code: 'EWL', name: 'East West', shape: 'straight', stations: EWL, key: ['EW24', 'EW8'], edges: [...chain(codesOf(EWL, 'EW')), ['EW4', 'CG1'], ['CG1', 'CG2']] },
  { code: 'NEL', name: 'North East', shape: 'straight', stations: NEL, key: ['NE6', 'NE12'], edges: chain(codesOf(NEL)) },
  { code: 'CCL', name: 'Circle', shape: 'loop', stations: CCL, key: [], edges: [...chain(codesOf(CCL).slice(0, 4)), ...chain(codesOf(CCL).slice(3), true)] },
  { code: 'DTL', name: 'Downtown', shape: 'straight', stations: DTL, key: ['DT11', 'DT26'], edges: chain(codesOf(DTL)) },
  { code: 'TEL', name: 'Thomson–East Coast', shape: 'straight', stations: TEL, key: ['TE9', 'TE20'], edges: chain(codesOf(TEL)) },
  { code: 'BPL', name: 'Bukit Panjang LRT', shape: 'loop', stations: BPL, key: [], edges: [...chain(codesOf(BPL).slice(0, 6)), ...chain(codesOf(BPL).slice(5), true)] },
  { code: 'SKL', name: 'Sengkang LRT', shape: 'loop', stations: SKL, key: [], edges: [...chain(['STC', ...codesOf(SKL, 'SW')], true), ...chain(['STC', ...codesOf(SKL, 'SE')], true)] },
  { code: 'PGL', name: 'Punggol LRT', shape: 'loop', stations: PGL, key: [], edges: [...chain(['PTC', ...codesOf(PGL, 'PW')], true), ...chain(['PTC', ...codesOf(PGL, 'PE')], true)] },
]

export const lineByCode = (code: string): Line | undefined => lines.find(line => line.code === code)

/** Which colour a line's track has, by number, so one drawing serves them all. The LRTs share the last. */
export const tints = ['NSL', 'EWL', 'NEL', 'CCL', 'DTL', 'TEL', 'LRT']
export const tintOf = (line: Line) => line.name.endsWith('LRT') ? tints.length - 1 : tints.indexOf(line.code)

/** Other codes LTA uses for a line: its APIs disagree on the LRTs, and extensions have codes of their own. */
export const aliases: Record<string, string> = {
  CGL: 'EWL', CEL: 'CCL', STL: 'SKL', SLRT: 'SKL', SWL: 'SKL', SEL: 'SKL', PTL: 'PGL', PLRT: 'PGL', PWL: 'PGL', PEL: 'PGL', BPLRT: 'BPL',
}

/**
 * The loop lines and East West's branch are drawn station by station, so a report says for each whether it is affected.
 * `drawn` lists those stations and tracks in the order of the report's `marks` (`markAt`).
 */
export function drawn(line: Line): { stations: string[]; edges: [string, string][] } {
  if (line.shape === 'loop') return { stations: codesOf(line.stations), edges: line.edges }
  if (line.code === 'EWL') return { stations: ['CG1', 'CG2'], edges: [['EW4', 'CG1'], ['CG1', 'CG2']] }
  return { stations: [], edges: [] }
}
export const maxDrawn = 36
/** Where a station's (`s`) or track's (`e`) mark is in a report: in groups of twelve, as an object holds at most 32 fields. */
export const markAt = (kind: 's' | 'e', i: number) => [`g${Math.floor(i / 12)}`, `${kind}${i}`] as const
/** A ride over the whole line, back to the interchange a loop closes at: Circle ends at Promenade again, Sengkang passes itself twice. */
export const ride = (line: Line): string[] => line.shape === 'loop' ? [line.edges[0]![0], ...line.edges.map(([, to]) => to)] : track(line)
/** The stations on a straight line's own track, without a branch. */
export const track = (line: Line): string[] => codesOf(line.stations).filter(code => !code.startsWith('CG'))
