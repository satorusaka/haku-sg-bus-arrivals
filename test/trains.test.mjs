// LTA's own scenarios from the DataMall API guide (v6.11, Annex C), then the shapes of each line's map.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawn, lines } from '../runtime/lines.ts'
import { between, lineReport, readAlerts, trainsReport } from '../runtime/trains.ts'

const now = new Date('2017-12-11T18:30:00+08:00')
const alerts = (Status, AffectedSegments, ...messages) => ({ value: { Status, AffectedSegments, Message: messages.map(([time, Content]) => ({ Content, CreatedDate: `2017-12-11 ${time}` })) } })
const segment = (Line, Stations, Direction = 'Both', help = '') => ({ Line, Direction, Stations, FreePublicBus: help, FreeMRTShuttle: help, MRTShuttleDirection: help && Direction })
const read = (...input) => readAlerts(alerts(...input), now)
const all = (...input) => trainsReport(read(...input), now)
const line = (code, ...input) => lineReport(code, read(...input), now)
const statuses = report => Object.fromEntries(report.lines.filter(({ status }) => status !== 'ok').map(({ code, status, short, detail }) => [code, [status, short, detail]]))

const nel = 'NE9,NE8,NE7,NE6'
const nel20 = ['16:57:25', '1657hrs : NEL - Additional travelling time of 20 minutes between Boon Keng and Dhoby Ghaut stations towards HarbourFront station due to a signal fault.']
const nel40 = ['17:11:27', '1711hrs : NEL - Additional travelling time of 40 minutes between Boon Keng and Dhoby Ghaut stations towards HarbourFront station due to a signal fault. Free bus rides available at designated stops towards HarbourFront station.']

test('normal service', () => {
  const report = all(1, [])
  assert.deepEqual([report.state, report.count, report.more, report.alert, report.lines.length], ['ok', 0, null, null, 9])
  assert.ok(report.lines.every(({ status, short }) => status === 'ok' && short === 'Normal'))
})

test('one line: stations first, then the time and reason once LTA writes them, then free buses', () => {
  const bare = all(2, [segment('NEL', nel, 'HarbourFront')]).alert
  assert.deepEqual([bare.big, bare.stretch, bare.towards, bare.message], ['Disrupted', 'Boon Keng → Dhoby Ghaut', 'HarbourFront', null])
  const told = all(2, [segment('NEL', nel, 'HarbourFront')], nel20).alert
  assert.deepEqual([told.big, told.unit, told.cause, told.since, told.bus], ['+20', 'min', 'signal fault', '2017-12-11T08:57:25.000Z', false])
  // The latest message wins, whichever way round LTA lists them.
  for (const messages of [[nel40, nel20], [nel20, nel40]]) {
    const helped = all(2, [segment('NEL', nel, 'HarbourFront', nel)], ...messages).alert
    assert.deepEqual([helped.short, helped.bus, helped.shuttle], ['+40 min', true, true])
  }
})

test('a recovered line is normal, even while its free buses still run and its last message is old', () => {
  assert.equal(all(1, [segment('NEL', '', 'HarbourFront', nel)], nel40, nel20).state, 'ok')
  assert.equal(all(1, [segment('NEL', '', 'HarbourFront', nel)], ['17:14:14', '1714hrs : NEL - Train service resumes. Free bus rides available at designated stops towards HarbourFront station.'], nel40).state, 'ok')
  assert.equal(all(1, [segment('', '', '', 'Free bus service island-wide')], ['18:25:24', '1825hrs: All train service resume. Free bus rides are still available island-wide.'], nel40).state, 'ok')
})

test('several lines, told in one message', () => {
  const ewl = segment('EWL', 'EW8,EW7,EW6,EW5,EW4,EW3,EW2,EW1'), nsl = segment('NSL', 'NS17,NS16,NS15,NS14,NS13,NS11,NS10,NS9', 'Jurong East')
  const dtl = segment('DTL', 'DT5,DT6,DT7,DT8,DT9,DT10,DT11,DT12,DT13,DT14,DT15,DT16,DT17', 'Both', 'Free bus service island-wide')
  const message = ['18:18:40', '1818hrs: DTL - No train service between Downtown and Beauty World stations in both direction due to signal fault. 1818hrs: EWL - Additional travelling time of 30 minutes between Paya Lebar and Pasir Ris stations due to a train fault at Paya Lebar station. 1818hrs: NSL - No train service between Bishan and Woodlands stations towards Jurong East station due to a signal fault. Free bus rides are available island-wide.']
  const report = all(2, [dtl, ewl, nsl], message)
  assert.deepEqual(statuses(report), {
    NSL: ['down', 'No service', 'Bishan → Woodlands'], EWL: ['down', '+30 min', 'Paya Lebar ↔ Pasir Ris'], DTL: ['down', 'No service', 'Beauty World ↔ Downtown'],
  })
  assert.deepEqual([report.count, report.more, report.others.map(({ code }) => code)], [3, '+2 lines', ['DTL', 'EWL']])
  // Two of them recover.
  const after = all(2, [dtl], ['18:22:07', '1822hrs: DTL - No train service between Downtown and Beauty World stations in both direction due to signal fault. 1822hrs: EWL - Train service resumes. 1822hrs: NSL - Train service resumes. Free bus rides are still available island-wide.'], message)
  assert.deepEqual([Object.keys(statuses(after)), after.more], [['DTL'], null])
})

test('a minor delay is only a sentence', () => {
  const west = line('SKL', 1, [], ['14:57:00', '1457hrs: SWL - Additional travelling time of 15 minutes on Seng Kang West LRT (West Loop).'])
  assert.deepEqual([west.status, west.short, west.stretch, west.between, west.located], ['delay', '+15 min', 'West Loop', '9 stations', true])
  assert.equal(all(1, [], ['15:20:00', '1520hrs: SWL - Train service resumes.'], ['14:57:00', '1457hrs: SWL - Additional travelling time of 15 minutes on Seng Kang West LRT (West Loop).']).state, 'ok')
  // No stretch to find: the sentence stands in, on the line it names.
  const vague = line('TEL', 1, [], ['18:05:00', 'Thomson-East Coast Line: trains are slower than usual, please add 10 minutes to your journey.'])
  assert.deepEqual([vague.status, vague.short, vague.located, vague.stretch], ['delay', '+10 min', false, null])
  assert.match(vague.message, /slower than usual/)
  assert.deepEqual(statuses(all(1, [], ['18:05:00', 'NSL: Expect delays between Yishun and Ang Mo Kio stations.'])), { NSL: ['delay', 'Delayed', 'Yishun ↔ Ang Mo Kio'] })
})

test('an advisory that names no line is a notice, and yesterday’s is gone', () => {
  const report = all(1, [], ['18:00:00', 'Train services will be extended on New Year’s Eve.'])
  assert.deepEqual([report.state, report.alert.code, report.alert.name, report.lines.some(({ status }) => status !== 'ok')], ['notice', null, 'Train service', false])
  assert.equal(trainsReport(readAlerts({ value: { Status: 1, AffectedSegments: [], Message: [{ Content: nel20[1], CreatedDate: '2017-12-10 08:00:00' }] } }, now), now).state, 'ok')
  assert.throws(() => readAlerts({}, now), /no train service alerts/)
})

test('a line’s map marks the stretch', () => {
  // LTA's 2017 example leaves out Canberra, which has opened since: the stretch still runs through it.
  const nsl = line('NSL', 2, [segment('NSL', 'NS17,NS16,NS15,NS14,NS13,NS11,NS10,NS9', 'Jurong East')])
  assert.deepEqual([nsl.spans, nsl.between], [{ a0: 7, a1: 15, b0: -1, b1: -1 }, '7 stops between'])
  assert.deepEqual(nsl.rows.map(({ name }) => name), ['11 to Marina South Pier', 'Bishan', 'Ang Mo Kio', 'Yio Chu Kang', '4 more affected', 'Admiralty', 'Woodlands', '7 to Jurong East'])
  assert.deepEqual(nsl.rows.map(({ up, down }) => [up, down]), [[1, 1], [1, 2], [2, 2], [2, 2], [2, 2], [2, 2], [2, 1], [1, 1]])

  const changi = line('EWL', 2, [segment('EWL', 'EW4,CG1,CG2')])
  assert.deepEqual(changi.rows.map(({ name, fork, branchDot }) => [name, fork, branchDot]).filter(([, fork, dot]) => fork || dot), [['Tanah Merah', 2, 0], ['Expo', 0, 2], ['Changi Airport', 0, 2]])
  assert.deepEqual([changi.marks.g0.s0, changi.marks.g0.s1, changi.marks.g0.e0], [1, 1.2, 1])

  // Round Circle the short way, over the join between its last station and its first.
  const circle = line('CCL', 1, [], ['18:05:00', '1805hrs: CCL - Additional travelling time of 10 minutes between HarbourFront and Esplanade stations.'])
  const { stations } = drawn(lines.find(({ code }) => code === 'CCL'))
  const hit = stations.filter((_, i) => circle.marks[`g${Math.floor(i / 12)}`][`s${i}`])
  assert.deepEqual(hit, ['CC3', 'CC4', 'CC29', 'CC30', 'CC31', 'CC32', 'CC33', 'CC34'])
})

test('the taller list opens more of the line, for the loops too', () => {
  const names = report => report.tallRows.map(({ name }) => name)
  assert.deepEqual(names(line('NSL', 1, [])), ['Jurong East', '2 stations', 'Choa Chu Kang', '3 stations', 'Woodlands', '3 stations', 'Yishun', '3 stations', 'Bishan', '6 stations', 'Dhoby Ghaut', '3 stations', 'Marina South Pier'])
  const nel = line('NEL', 2, [segment('NEL', 'NE9,NE8,NE7,NE6', 'HarbourFront')])
  assert.equal(nel.tallRows.length, 14)
  assert.deepEqual(nel.tallRows.filter(({ tone }) => tone === 'affected').map(({ name }) => name), ['Boon Keng', 'Farrer Park', 'Little India', 'Dhoby Ghaut'])
  // Sengkang is a ride round the west loop, then the east one.
  const west = line('SKL', 1, [], ['14:57:00', '1457hrs: SWL - Additional travelling time of 15 minutes on Seng Kang West LRT (West Loop).'])
  assert.deepEqual([names(west)[0], names(west)[8], names(west).at(-1)], ['Sengkang', 'Sengkang', 'Sengkang'])
  assert.deepEqual([west.tallRows[0].down, west.tallRows[8].up, west.tallRows[8].down], [2, 2, 1])
})

test('every line is whole: stations connect, and each fits its report', () => {
  assert.deepEqual(lines.map(({ stations }) => stations.length), [27, 35, 17, 33, 37, 29, 13, 14, 15])
  for (const entry of lines) {
    for (const { code } of entry.stations) assert.ok(between(entry, entry.stations[0].code, code).length, `${code} connects`)
    // Any stretch leaves at most eight rows that add up to the line.
    for (const from of entry.stations) for (const to of entry.stations) {
      const { rows, tallRows } = lineReport(entry.code, read(2, [segment(entry.code, between(entry, from.code, to.code).join(','))]), now)
      assert.ok(tallRows.length <= 14 && tallRows.length > 2, `${from.code} to ${to.code}: ${tallRows.length} tall rows`)
      if (entry.shape === 'loop') { assert.equal(rows.length, 0); continue }
      assert.ok(rows.length <= 8 && rows.length > 2, `${from.code} to ${to.code}: ${rows.length} rows`)
      const counted = rows.reduce((sum, { code, name }) => sum + (code ? 1 : Number.parseInt(name)), 0)
      const branch = rows.some(({ code }) => code === 'CG1')
      assert.equal(counted, entry.stations.length - (entry.code === 'EWL' && !branch ? 2 : 0), `${from.code} to ${to.code}`)
    }
  }
})
