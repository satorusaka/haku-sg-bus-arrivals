var __module = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // runtime/module.mjs
  var module_exports = {};
  __export(module_exports, {
    capability: () => capability,
    catalog: () => catalog,
    options: () => options,
    refresh: () => refresh
  });

  // runtime/board.mjs
  var sgt = 8 * 60 * 60 * 1e3;
  var minute = 60 * 1e3;
  function distance(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.latitude - a.latitude) * rad;
    const dLon = (b.longitude - a.longitude) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * 63710088e-1 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  var tidy = (text, max = 64) => String(text ?? "").replace(/[\p{Cc}\p{Cs}]/gu, "").replace(/\s+/g, " ").trim().slice(0, max);
  function stopLabel(stop, metres) {
    const name = `${tidy(stop.Description) || "Bus stop"} \xB7 ${stop.BusStopCode}`;
    if (metres === null || metres === void 0) return tidy(name, 120);
    const away2 = metres < 950 ? `${Math.max(10, Math.round(metres / 10) * 10)} m` : `${(metres / 1e3).toFixed(1)} km`;
    return tidy(`${name} \xB7 ${away2}`, 120);
  }
  function clock(now) {
    const local = new Date(now.getTime() + sgt);
    const day3 = local.getUTCDay();
    return { minutes: local.getUTCHours() * 60 + local.getUTCMinutes(), day: day3 === 0 ? "SUN" : day3 === 6 ? "SAT" : "WD" };
  }
  var hhmm = (value) => /^\d{4}$/.test(value ?? "") ? Number(value.slice(0, 2)) * 60 + Number(value.slice(2)) : null;
  function operating(row, now) {
    const { minutes, day: day3 } = clock(now);
    const yesterday = clock(new Date(now.getTime() - 24 * 60 * minute)).day;
    const window = (first, last, at) => {
      if (first === null || last === null) return null;
      if (first <= last) return at >= first - 10 && at <= last + 10;
      return at >= first - 10 || at <= last + 10;
    };
    const today = window(hhmm(row[`${day3}_FirstBus`]), hhmm(row[`${day3}_LastBus`]), minutes);
    const yesterdayLast = hhmm(row[`${yesterday}_LastBus`]);
    const lateLast = yesterdayLast !== null && yesterdayLast < 4 * 60 && minutes <= yesterdayLast + 10;
    return today === null ? lateLast ? true : null : today || lateLast;
  }
  function lastBusAt(row, now) {
    return hhmm(row[`${clock(now).day}_LastBus`]);
  }
  var loads = { SEA: "seats", SDA: "standing", LSD: "full" };
  var decks = { SD: "Single deck", DD: "Double deck", BD: "Bendy" };
  var time = (value) => {
    if (!value) return null;
    const at = new Date(value);
    return Number.isNaN(at.getTime()) ? null : value;
  };
  function byNumber(a, b) {
    const parts = (text) => text.match(/\d+|\D+/g) ?? [];
    const [x, y] = [parts(a), parts(b)];
    for (let index2 = 0; index2 < Math.min(x.length, y.length); index2++) {
      const [p, q] = [x[index2], y[index2]];
      if (p === q) continue;
      const [pn, qn] = [/^\d/.test(p), /^\d/.test(q)];
      if (pn && qn) return Number(p) - Number(q) || p.length - q.length;
      if (pn !== qn) return pn ? -1 : 1;
      return p < q ? -1 : 1;
    }
    return x.length - y.length;
  }
  function boardReport({ stop, arrival, routes: routes2 = [], services: services2 = /* @__PURE__ */ new Map(), names: names2 = /* @__PURE__ */ new Map(), now = /* @__PURE__ */ new Date() }) {
    const serviceRow = (no, direction) => services2.get(`${no}:${direction}`) ?? services2.get(`${no}:1`);
    const nameOf2 = (code) => tidy(names2.get(code)) || code || "";
    const routeRows = /* @__PURE__ */ new Map();
    for (const row of routes2) if (row.BusStopCode === stop.BusStopCode) routeRows.set(row.ServiceNo, [...routeRows.get(row.ServiceNo) ?? [], row]);
    const board = [];
    const seen = /* @__PURE__ */ new Set();
    for (const service of arrival?.Services ?? []) {
      const no = tidy(service.ServiceNo, 5);
      if (!no || seen.has(no)) continue;
      seen.add(no);
      const [next, then] = [service.NextBus, service.NextBus2];
      const nextAt = time(next?.EstimatedArrival);
      const thenAt = time(then?.EstimatedArrival);
      const loop = Boolean(next?.OriginCode) && next.OriginCode === next.DestinationCode;
      const info = [...services2.values()].find((row) => row.ServiceNo === no && row.OriginCode === next?.OriginCode) ?? serviceRow(no, 1);
      const destination = loop ? tidy(info?.LoopDesc) || nameOf2(next.DestinationCode) : nameOf2(next?.DestinationCode);
      const rows2 = routeRows.get(no) ?? [];
      const last = rows2.map((row) => lastBusAt(row, now)).find((value) => value !== null) ?? null;
      const nextClock = nextAt ? clock(new Date(nextAt)).minutes : null;
      board.push({
        no,
        destination: destination || "Bus",
        loop,
        status: nextAt ? "ok" : statusWithout(rows2, now),
        next: nextAt,
        nextLive: Number(next?.Monitored) === 1,
        load: nextAt ? loads[next?.Load] ?? null : null,
        deck: nextAt ? decks[next?.Type] ?? null : null,
        then: nextAt ? thenAt : null,
        thenLive: Number(then?.Monitored) === 1,
        lastBus: Boolean(nextAt && !thenAt && last !== null && nextClock !== null && Math.abs(nextClock - last) <= 15)
      });
    }
    for (const [no, rows2] of routeRows) {
      if (seen.has(no)) continue;
      const row = rows2[0];
      const info = serviceRow(no, row.Direction);
      const loop = Boolean(info) && info.OriginCode === info.DestinationCode;
      board.push({
        no: tidy(no, 5),
        destination: (loop ? tidy(info.LoopDesc) || nameOf2(info.DestinationCode) : nameOf2(info?.DestinationCode)) || "Bus",
        loop,
        status: statusWithout(rows2, now),
        next: null,
        nextLive: false,
        load: null,
        deck: null,
        then: null,
        thenLive: false,
        lastBus: false
      });
    }
    const order = { ok: 0, noEstimate: 1, notInOperation: 2 };
    board.sort((a, b) => order[a.status] - order[b.status] || (a.next && b.next ? Date.parse(a.next) - Date.parse(b.next) : 0) || byNumber(a.no, b.no));
    const listed2 = board.slice(0, 36);
    const [first = null, ...later] = listed2;
    return {
      stop: { code: stop.BusStopCode, name: tidy(stop.Description) || stop.BusStopCode, road: tidy(stop.RoadName) || null },
      first,
      later,
      services: listed2,
      byNumber: [...listed2].sort((a, b) => byNumber(a.no, b.no)),
      // Every service number, in number order, for the widgets' Favourites setting to pick from.
      serviceNumbers: [...new Set([...listed2].sort((a, b) => byNumber(a.no, b.no)).map((service) => service.no))],
      updatedAt: now.toISOString()
    };
  }
  function statusWithout(rows2, now) {
    const states = rows2.map((row) => operating(row, now));
    if (states.includes(true)) return "noEstimate";
    if (states.length && states.every((state) => state === false)) return "notInOperation";
    return "noEstimate";
  }

  // runtime/lines.ts
  var stations = (list) => list.split("; ").map((entry) => {
    const space = entry.indexOf(" ");
    return { code: entry.slice(0, space), name: entry.slice(space + 1) };
  });
  var chain = (codes, closed = false) => codes.flatMap((code, i) => i + 1 < codes.length ? [[code, codes[i + 1]]] : closed ? [[code, codes[0]]] : []);
  var codesOf = (list, prefix = "") => list.map((station) => station.code).filter((code) => code.startsWith(prefix));
  var NSL = stations("NS1 Jurong East; NS2 Bukit Batok; NS3 Bukit Gombak; NS4 Choa Chu Kang; NS5 Yew Tee; NS7 Kranji; NS8 Marsiling; NS9 Woodlands; NS10 Admiralty; NS11 Sembawang; NS12 Canberra; NS13 Yishun; NS14 Khatib; NS15 Yio Chu Kang; NS16 Ang Mo Kio; NS17 Bishan; NS18 Braddell; NS19 Toa Payoh; NS20 Novena; NS21 Newton; NS22 Orchard; NS23 Somerset; NS24 Dhoby Ghaut; NS25 City Hall; NS26 Raffles Place; NS27 Marina Bay; NS28 Marina South Pier");
  var EWL = stations("EW33 Tuas Link; EW32 Tuas West Road; EW31 Tuas Crescent; EW30 Gul Circle; EW29 Joo Koon; EW28 Pioneer; EW27 Boon Lay; EW26 Lakeside; EW25 Chinese Garden; EW24 Jurong East; EW23 Clementi; EW22 Dover; EW21 Buona Vista; EW20 Commonwealth; EW19 Queenstown; EW18 Redhill; EW17 Tiong Bahru; EW16 Outram Park; EW15 Tanjong Pagar; EW14 Raffles Place; EW13 City Hall; EW12 Bugis; EW11 Lavender; EW10 Kallang; EW9 Aljunied; EW8 Paya Lebar; EW7 Eunos; EW6 Kembangan; EW5 Bedok; EW4 Tanah Merah; EW3 Simei; EW2 Tampines; EW1 Pasir Ris; CG1 Expo; CG2 Changi Airport");
  var NEL = stations("NE1 HarbourFront; NE3 Outram Park; NE4 Chinatown; NE5 Clarke Quay; NE6 Dhoby Ghaut; NE7 Little India; NE8 Farrer Park; NE9 Boon Keng; NE10 Potong Pasir; NE11 Woodleigh; NE12 Serangoon; NE13 Kovan; NE14 Hougang; NE15 Buangkok; NE16 Sengkang; NE17 Punggol; NE18 Punggol Coast");
  var CCL = stations("CC1 Dhoby Ghaut; CC2 Bras Basah; CC3 Esplanade; CC4 Promenade; CC5 Nicoll Highway; CC6 Stadium; CC7 Mountbatten; CC8 Dakota; CC9 Paya Lebar; CC10 MacPherson; CC11 Tai Seng; CC12 Bartley; CC13 Serangoon; CC14 Lorong Chuan; CC15 Bishan; CC16 Marymount; CC17 Caldecott; CC19 Botanic Gardens; CC20 Farrer Road; CC21 Holland Village; CC22 Buona Vista; CC23 one-north; CC24 Kent Ridge; CC25 Haw Par Villa; CC26 Pasir Panjang; CC27 Labrador Park; CC28 Telok Blangah; CC29 HarbourFront; CC30 Keppel; CC31 Cantonment; CC32 Prince Edward Road; CC33 Marina Bay; CC34 Bayfront");
  var DTL = stations("DT1 Bukit Panjang; DT2 Cashew; DT3 Hillview; DT4 Hume; DT5 Beauty World; DT6 King Albert Park; DT7 Sixth Avenue; DT8 Tan Kah Kee; DT9 Botanic Gardens; DT10 Stevens; DT11 Newton; DT12 Little India; DT13 Rochor; DT14 Bugis; DT15 Promenade; DT16 Bayfront; DT17 Downtown; DT18 Telok Ayer; DT19 Chinatown; DT20 Fort Canning; DT21 Bencoolen; DT22 Jalan Besar; DT23 Bendemeer; DT24 Geylang Bahru; DT25 Mattar; DT26 MacPherson; DT27 Ubi; DT28 Kaki Bukit; DT29 Bedok North; DT30 Bedok Reservoir; DT31 Tampines West; DT32 Tampines; DT33 Tampines East; DT34 Upper Changi; DT35 Expo; DT36 Xilin; DT37 Sungei Bedok");
  var TEL = stations("TE1 Woodlands North; TE2 Woodlands; TE3 Woodlands South; TE4 Springleaf; TE5 Lentor; TE6 Mayflower; TE7 Bright Hill; TE8 Upper Thomson; TE9 Caldecott; TE11 Stevens; TE12 Napier; TE13 Orchard Boulevard; TE14 Orchard; TE15 Great World; TE16 Havelock; TE17 Outram Park; TE18 Maxwell; TE19 Shenton Way; TE20 Marina Bay; TE22 Gardens by the Bay; TE23 Tanjong Rhu; TE24 Katong Park; TE25 Tanjong Katong; TE26 Marine Parade; TE27 Marine Terrace; TE28 Siglap; TE29 Bayshore; TE30 Bedok South; TE31 Sungei Bedok");
  var BPL = stations("BP1 Choa Chu Kang; BP2 South View; BP3 Keat Hong; BP4 Teck Whye; BP5 Phoenix; BP6 Bukit Panjang; BP7 Petir; BP8 Pending; BP9 Bangkit; BP10 Fajar; BP11 Segar; BP12 Jelapang; BP13 Senja");
  var SKL = stations("STC Sengkang; SW1 Cheng Lim; SW2 Farmway; SW3 Kupang; SW4 Thanggam; SW5 Fernvale; SW6 Layar; SW7 Tongkang; SW8 Renjong; SE1 Compassvale; SE2 Rumbia; SE3 Bakau; SE4 Kangkar; SE5 Ranggung");
  var PGL = stations("PTC Punggol; PW1 Sam Kee; PW2 Teck Lee; PW3 Punggol Point; PW4 Samudera; PW5 Nibong; PW6 Sumang; PW7 Soo Teck; PE1 Cove; PE2 Meridian; PE3 Coral Edge; PE4 Riviera; PE5 Kadaloor; PE6 Oasis; PE7 Damai");
  var lines = [
    { code: "NSL", name: "North South", shape: "straight", stations: NSL, key: ["NS9", "NS24"], edges: chain(codesOf(NSL)) },
    { code: "EWL", name: "East West", shape: "straight", stations: EWL, key: ["EW24", "EW8"], edges: [...chain(codesOf(EWL, "EW")), ["EW4", "CG1"], ["CG1", "CG2"]] },
    { code: "NEL", name: "North East", shape: "straight", stations: NEL, key: ["NE6", "NE12"], edges: chain(codesOf(NEL)) },
    { code: "CCL", name: "Circle", shape: "loop", stations: CCL, key: [], edges: [...chain(codesOf(CCL).slice(0, 4)), ...chain(codesOf(CCL).slice(3), true)] },
    { code: "DTL", name: "Downtown", shape: "straight", stations: DTL, key: ["DT11", "DT26"], edges: chain(codesOf(DTL)) },
    { code: "TEL", name: "Thomson\u2013East Coast", shape: "straight", stations: TEL, key: ["TE9", "TE20"], edges: chain(codesOf(TEL)) },
    { code: "BPL", name: "Bukit Panjang LRT", shape: "loop", stations: BPL, key: [], edges: [...chain(codesOf(BPL).slice(0, 6)), ...chain(codesOf(BPL).slice(5), true)] },
    { code: "SKL", name: "Sengkang LRT", shape: "loop", stations: SKL, key: [], edges: [...chain(["STC", ...codesOf(SKL, "SW")], true), ...chain(["STC", ...codesOf(SKL, "SE")], true)] },
    { code: "PGL", name: "Punggol LRT", shape: "loop", stations: PGL, key: [], edges: [...chain(["PTC", ...codesOf(PGL, "PW")], true), ...chain(["PTC", ...codesOf(PGL, "PE")], true)] }
  ];
  var lineByCode = (code) => lines.find((line) => line.code === code);
  var tints = ["NSL", "EWL", "NEL", "CCL", "DTL", "TEL", "LRT"];
  var tintOf = (line) => line.name.endsWith("LRT") ? tints.length - 1 : tints.indexOf(line.code);
  var aliases = {
    CGL: "EWL",
    CEL: "CCL",
    STL: "SKL",
    SLRT: "SKL",
    SWL: "SKL",
    SEL: "SKL",
    PTL: "PGL",
    PLRT: "PGL",
    PWL: "PGL",
    PEL: "PGL",
    BPLRT: "BPL"
  };
  function drawn(line) {
    if (line.shape === "loop") return { stations: codesOf(line.stations), edges: line.edges };
    if (line.code === "EWL") return { stations: ["CG1", "CG2"], edges: [["EW4", "CG1"], ["CG1", "CG2"]] };
    return { stations: [], edges: [] };
  }
  var maxDrawn = 36;
  var markAt = (kind, i) => [`g${Math.floor(i / 12)}`, `${kind}${i}`];
  var ride = (line) => line.shape === "loop" ? [line.edges[0][0], ...line.edges.map(([, to]) => to)] : track(line);
  var track = (line) => codesOf(line.stations).filter((code) => !code.startsWith("CG"));

  // runtime/trains.ts
  var day = 24 * 60 * 60 * 1e3;
  var tidy2 = (text, max = 64) => String(text ?? "").replace(/[\p{Cc}\p{Cs}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, max);
  var plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
  var words = { ok: "Normal", notice: "Notice", delay: "Delay", down: "Disruption" };
  function instant(created) {
    const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec(String(created ?? ""));
    const at = match ? Date.parse(`${match[1]}T${match[2]}+08:00`) : NaN;
    return Number.isFinite(at) ? new Date(at).toISOString() : null;
  }
  var lineNames = [
    [/north[\s–-]*south line/i, "NSL"],
    [/east[\s–-]*west line/i, "EWL"],
    [/north[\s–-]*east line/i, "NEL"],
    [/circle line/i, "CCL"],
    [/downtown line/i, "DTL"],
    [/thomson[\s–-]*east coast line/i, "TEL"],
    [/bukit panjang lrt/i, "BPL"],
    [/seng\s?kang (west |east )?lrt/i, "SKL"],
    [/punggol (west |east )?lrt/i, "PGL"]
  ];
  var knownCode = [...lines.map((line) => line.code), ...Object.keys(aliases)].join("|");
  function sentences(message) {
    const since = instant(message.CreatedDate);
    const text = tidy2(message.Content, 2e3);
    const starts = [...text.matchAll(new RegExp(`(?:\\b\\d{3,4}\\s?hrs?\\s*[:\\-\u2013]?\\s*)(?:[\\[(]?\\b(${knownCode})\\b[\\])]?\\s*[:\\-\u2013]?\\s*)?|(?:^|(?<=[.;]\\s))[\\[(]?\\b(${knownCode})\\b[\\])]?\\s*[:\\-\u2013]\\s*`, "g"))];
    const parts = starts.length ? starts.map((start, i) => ({ code: start[1] ?? start[2] ?? null, text: text.slice(start.index + start[0].length, starts[i + 1]?.index).trim() })) : [];
    const lead = starts.length ? text.slice(0, starts[0].index).trim() : text;
    if (lead) parts.unshift({ code: null, text: lead });
    return parts.filter((part) => part.text).map((part) => {
      const code = part.code ?? lineNames.find(([name]) => name.test(part.text))?.[1] ?? null;
      return { line: code ? aliases[code] ?? code : null, code, text: part.text, since };
    });
  }
  var over = /\b(resum|recover|restored|back to normal|normal(ly)? (train )?service|(has|have) ceased|running normally)/i;
  var stopped = /\bno (train )?service|service (is |has been |are )?(unavailable|suspended|not available)|not running|suspended/i;
  var slower = /delay|additional|longer|slower|extra|travell?ing time|travel time|fault/i;
  function stationNamed(line, name) {
    const wanted = plain(name).replace(/(mrt|lrt)?stations?$/, "").replace(/(mrt|lrt)$/, "");
    return wanted ? line.stations.find((station) => plain(station.name) === wanted || plain(station.code) === wanted)?.code ?? null : null;
  }
  var nameOf = (line, code) => line.stations.find((station) => station.code === code)?.name ?? null;
  function between(line, from, to) {
    const back = /* @__PURE__ */ new Map([[from, null]]);
    const queue = [from];
    while (queue.length && !back.has(to)) {
      const here = queue.shift();
      for (const [a, b] of line.edges) {
        const next = a === here ? b : b === here ? a : null;
        if (next && !back.has(next)) {
          back.set(next, here);
          queue.push(next);
        }
      }
    }
    const path = [];
    for (let at = back.has(to) ? to : null; at; at = back.get(at)) path.unshift(at);
    return path;
  }
  function wholeLoop(line, hit) {
    const [west, east] = line.code === "SKL" ? ["SW", "SE"] : line.code === "PGL" ? ["PW", "PE"] : [];
    if (!west || !east) return null;
    const all = (prefix) => line.stations.filter((station) => station.code.startsWith(prefix)).every((station) => hit.has(station.code));
    const any = (prefix) => [...hit].some((code) => code.startsWith(prefix));
    return all(west) && !any(east) ? "West Loop" : all(east) && !any(west) ? "East Loop" : null;
  }
  function stretchIn(line, sentence) {
    const loop = /west loop/i.test(sentence.text) || /^[SP]WL$/.test(sentence.code ?? "") ? "W" : /east loop/i.test(sentence.text) || /^[SP]EL$/.test(sentence.code ?? "") ? "E" : null;
    if (loop && (line.code === "SKL" || line.code === "PGL")) {
      const prefix = line.code[0] + loop;
      return line.stations.map((station) => station.code).filter((code) => !/\d/.test(code) || code.startsWith(prefix));
    }
    for (const match of sentence.text.matchAll(/\b(?:between|from|btw)\s+(.+?)\s+(?:and|to)\s+(.+?)(?=\s+(?:mrt|lrt)?\s*stations?\b|\s+(?:towards?|due|in both|because|and|with|will)\b|[.,;(]|$)/gi)) {
      const from = stationNamed(line, match[1]), to = stationNamed(line, match[2]);
      if (from && to && from !== to) return between(line, from, to);
    }
    return [];
  }
  var listed = (line, codes) => {
    const known = new Set(line.stations.map((station) => station.code));
    const list = [...new Set(String(codes ?? "").split(/[\s,;|]+/).filter((code) => known.has(code)))];
    const path = list.length > 1 ? between(line, list[0], list.at(-1)) : [];
    return list.every((code) => path.includes(code)) ? path : list;
  };
  function trouble(line, segments, sentence) {
    const affected = segments.filter((segment) => String(segment.Stations ?? "").trim());
    if (!affected.length && segments.length) return null;
    if (!affected.length && (!sentence || over.test(sentence.text))) return null;
    const text = sentence && !over.test(sentence.text) ? sentence.text : "";
    let hit = [...new Set(affected.flatMap((segment) => listed(line, segment.Stations)))];
    if (!hit.length && sentence && text) hit = stretchIn(line, sentence);
    const first = affected.length ? listed(line, affected[0].Stations) : hit;
    let from = first[0] ?? null, to = first.length > 1 ? first.at(-1) : null;
    const minutes = Number(/(\d{1,3})\s*-?\s*min/i.exec(text)?.[1] ?? 0);
    const status = affected.length || stopped.test(text) ? "down" : slower.test(text) ? "delay" : "notice";
    const big = stopped.test(text) ? "No service" : minutes ? `+${minutes}` : status === "down" ? "Disrupted" : status === "delay" ? "Delayed" : "Notice";
    const direction = String(affected[0]?.Direction ?? "").trim();
    const heading = /\btowards?\s+(.+?)(?=\s+(?:mrt|lrt)?\s*stations?\b|\s+(?:due|because)\b|[.,;(]|$)/i.exec(text)?.[1] ?? "";
    const goal = /^both/i.test(direction) || /both direction/i.test(text) ? null : stationNamed(line, direction) ?? stationNamed(line, heading);
    if (goal && from && to && between(line, from, goal).length < between(line, to, goal).length) [from, to] = [to, from];
    const set = new Set(hit);
    const loop = wholeLoop(line, set);
    const all = hit.length === line.stations.length;
    if (loop || all) {
      from = null;
      to = null;
    }
    const [a, b] = [nameOf(line, from), nameOf(line, to)];
    const cause = /\bdue to (?:an? |the )?(.+?)(?=\s+(?:at|on|near|between)\b|[.,;(]|$)/i.exec(text)?.[1];
    const offered = (value, words2) => String(value ?? "").trim() !== "" || words2.test(text);
    return {
      line,
      status,
      big,
      unit: big.startsWith("+") ? "min" : null,
      minutes,
      hit,
      from: a,
      to: b,
      both: !goal,
      stretch: loop ?? (all ? "Whole line" : a && b ? `${a} ${goal ? "\u2192" : "\u2194"} ${b}` : a),
      towards: nameOf(line, goal),
      cause: cause ? tidy2(cause, 60) : null,
      since: sentence?.since ?? null,
      bus: segments.some((segment) => offered(segment.FreePublicBus, /free (public )?(bus rides?|bus services?|buses|boarding)/i)) || !segments.length && /free (public )?(bus rides?|bus services?|buses|boarding)/i.test(text),
      shuttle: segments.some((segment) => offered(segment.FreeMRTShuttle, /shuttle/i)) || !segments.length && /shuttle/i.test(text),
      message: text ? tidy2(text, 400) : null
    };
  }
  var rank = { down: 3, delay: 2, notice: 1, ok: 0 };
  function readAlerts(alerts, now) {
    const value = alerts?.value;
    if (!value || typeof value !== "object") throw new Error("LTA DataMall sent no train service alerts");
    const segments = Array.isArray(value.AffectedSegments) ? value.AffectedSegments : [];
    const messages = (Array.isArray(value.Message) ? value.Message : []).map((message) => ({ message, at: Date.parse(instant(message?.CreatedDate) ?? "") })).filter(({ at }) => !(now.getTime() - at > day)).sort((a, b) => (Number.isFinite(b.at) ? b.at : 0) - (Number.isFinite(a.at) ? a.at : 0));
    const latest = /* @__PURE__ */ new Map();
    let general;
    for (const [index2, { message }] of messages.entries()) {
      const parts = sentences(message);
      const cleared = parts.some((part) => !part.line && over.test(part.text));
      for (const part of parts) {
        if (part.line) {
          if (!latest.has(part.line)) latest.set(part.line, part);
        } else if (index2 === 0 && !cleared && !parts.some((other) => other.line)) general = part;
      }
      if (cleared) break;
    }
    const segmentsOf = (line) => segments.filter((segment) => (aliases[segment?.Line ?? ""] ?? segment?.Line) === line.code);
    const found = lines.flatMap((line) => trouble(line, segmentsOf(line), latest.get(line.code)) ?? []);
    if (!found.length && general) {
      const status = Number(value.Status) === 2 || stopped.test(general.text) ? "down" : slower.test(general.text) ? "delay" : "notice";
      found.push({
        line: null,
        status,
        big: status === "down" ? "Disrupted" : status === "delay" ? "Delayed" : "Notice",
        unit: null,
        minutes: 0,
        hit: [],
        from: null,
        to: null,
        both: true,
        stretch: null,
        towards: null,
        cause: null,
        since: general.since,
        bus: false,
        shuttle: false,
        message: tidy2(general.text, 400)
      });
    }
    const weight = (t) => rank[t.status] * 1e4 + (t.big === "No service" ? 1e3 : t.minutes);
    return found.sort((a, b) => weight(b) - weight(a));
  }
  var short = (t) => t.unit ? `${t.big} ${t.unit}` : t.big;
  function trainsReport(troubles, now) {
    const by = new Map(troubles.map((t) => [t.line?.code, t]));
    const all = lines.map((line) => {
      const t = by.get(line.code);
      return { code: line.code, name: line.name, status: t?.status ?? "ok", short: t ? short(t) : "Normal", detail: t?.stretch ?? null };
    });
    const [worst, ...rest] = troubles;
    return {
      state: worst?.status ?? "ok",
      count: troubles.length,
      more: rest.length ? `+${rest.length} line${rest.length > 1 ? "s" : ""}` : null,
      lines: all,
      others: rest.flatMap((t) => t.line ? [{ code: t.line.code, name: t.line.name, status: t.status, short: short(t), detail: t.stretch ?? t.line.name }] : []),
      alert: worst ? {
        code: worst.line?.code ?? null,
        name: worst.line?.name ?? "Train service",
        status: worst.status,
        big: worst.big,
        unit: worst.unit,
        short: short(worst),
        stretch: worst.stretch,
        towards: worst.towards,
        cause: worst.cause,
        since: worst.since,
        bus: worst.bus,
        shuttle: worst.shuttle,
        message: worst.message
      } : null,
      updatedAt: now.toISOString()
    };
  }
  var changes = (line, code) => lines.some((other) => other !== line && other.stations.some(({ name }) => name === nameOf(line, code)));
  var listRows = 8;
  var tallRows = 14;
  function stationRows(line, hit, reverse = false, max = listRows) {
    const tall = max > listRows;
    const branch = line.stations.some((station) => station.code.startsWith("CG") && hit.has(station.code));
    let order = ride(line);
    if (branch) order.splice(order.indexOf("EW4") + 1, 0, "CG1", "CG2");
    else if (reverse) order = order.reverse();
    const bad = order.map((code) => hit.has(code));
    const onBranch = (i) => order[i].startsWith("CG");
    const layout = (shown2) => {
      const items2 = [];
      for (let i = 0; i < order.length; i++) {
        if (shown2.has(i)) {
          items2.push({ at: i });
          continue;
        }
        const from = i;
        while (i + 1 < order.length && !shown2.has(i + 1)) i++;
        items2.push(from === i ? { at: i } : { from, to: i });
      }
      return items2;
    };
    const spans = [];
    bad.forEach((on, i) => {
      if (on) {
        if (bad[i - 1]) spans.at(-1)[1] = i;
        else spans.push([i, i]);
      }
    });
    spans.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
    const wanted = [];
    if (branch) wanted.push(...["EW4", "CG1", "CG2"].map((code) => order.indexOf(code)));
    for (const [a, b] of spans) wanted.push(a, b);
    for (const [a, b] of spans) for (let step = 1; step < (tall ? 4 : 6); step++) for (const i of [a + step, b - step]) if (i > a && i < b) wanted.push(i);
    if (spans.length) for (let step = 1; step < 8; step++) for (const [a, b] of spans) wanted.push(a - step, b + step);
    else wanted.push(0, order.length - 1, ...line.key.map((code) => order.indexOf(code)));
    const shown = /* @__PURE__ */ new Set();
    const show = (i) => {
      if (i < 0 || i >= order.length || shown.has(i)) return false;
      shown.add(i);
      if (layout(shown).length <= max) return true;
      shown.delete(i);
      return false;
    };
    wanted.forEach(show);
    const next = () => {
      const folds = layout(shown).flatMap((item) => "at" in item ? [] : [item]).sort((a, b) => b.to - b.from - (a.to - a.from));
      if (!folds[0]) return -1;
      const { from, to } = folds[0], middle = (from + to) / 2;
      const inside = order.map((_, i) => i).slice(from, to + 1).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
      return inside.find((i) => changes(line, order[i])) ?? inside[0];
    };
    if (tall) while (show(next())) {
    }
    const name = (i) => nameOf(line, order[i]);
    const main = order.map((_, i) => i).filter((i) => !onBranch(i));
    const joined = (i, step) => {
      const next2 = main[main.indexOf(i) + step];
      return next2 === void 0 ? 0 : bad[i] && bad[next2] ? 2 : 1;
    };
    const items = layout(shown);
    return items.map((item, index2) => {
      const none = { fork: 0, branchUp: 0, branchDown: 0, branchDot: 0 };
      if ("at" in item) {
        const i = item.at, tone = bad[i] ? "affected" : spans.length ? "quiet" : "normal";
        if (onBranch(i)) {
          const before = main.findLast((m) => m < i), through = joined(before, 1), last = !order[i + 1] || !onBranch(i + 1);
          const from = order[i] === "CG1" ? order.indexOf("EW4") : i - 1;
          return {
            name: name(i),
            code: order[i],
            tone,
            up: through,
            down: through,
            dot: 0,
            fork: 0,
            branchUp: bad[i] && bad[from] ? 2 : 1,
            branchDown: last ? 0 : bad[i] && bad[i + 1] ? 2 : 1,
            branchDot: bad[i] ? 2 : 1
          };
        }
        return {
          ...none,
          name: name(i),
          code: order[i],
          tone,
          up: joined(i, -1),
          down: joined(i, 1),
          dot: bad[i] ? 2 : 1,
          ...branch && order[i] === "EW4" ? { fork: bad[i] && bad[i + 1] ? 2 : 1 } : {}
        };
      }
      const count = item.to - item.from + 1, some = bad.slice(item.from, item.to + 1);
      const on = some.every(Boolean);
      const words2 = on ? `${count} more affected` : index2 === 0 && spans.length ? `${count} to ${name(0)}` : index2 === items.length - 1 && spans.length ? `${count} to ${name(order.length - 1)}` : `${count} stations`;
      return { ...none, name: !on && some.some(Boolean) ? `${words2} \xB7 more affected` : words2, code: null, tone: "fold", up: on ? 2 : 1, down: on ? 2 : 1, dot: 0 };
    });
  }
  function runs(line, hit) {
    const found = [];
    track(line).forEach((code, i) => {
      if (!hit.has(code)) return;
      const last = found.at(-1);
      if (last && last[1] === i - 1) last[1] = i;
      else found.push([i, i]);
    });
    return found.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
  }
  function lineReport(code, troubles, now) {
    const line = lineByCode(code);
    if (!line) return null;
    const t = troubles.find((entry) => entry.line === line);
    const hit = new Set(t?.hit ?? []);
    const ends = new Set(line.stations.filter((station) => station.name === t?.from || station.name === t?.to).map((station) => station.code));
    const { stations: stations2, edges } = drawn(line);
    const marks = {};
    for (let i = 0; i < maxDrawn; i++) {
      const at = stations2[i], edge = edges[i];
      const put = (kind, value) => {
        const [group, key] = markAt(kind, i);
        (marks[group] ??= {})[key] = value;
      };
      put("s", !at || !hit.has(at) ? 0 : ends.has(at) ? 1.2 : 1);
      put("e", edge && hit.has(edge[0]) && hit.has(edge[1]) ? 1 : 0);
    }
    const [a = [-1, -1], b = [-1, -1]] = line.shape === "straight" ? runs(line, hit) : [];
    const main = track(line), count = hit.size - 2;
    const order = (name) => main.indexOf(line.stations.find((station) => station.name === name)?.code ?? "");
    const reverse = order(t?.from) > order(t?.to) && order(t?.to) >= 0;
    return {
      code,
      name: line.name,
      status: t?.status ?? "ok",
      word: words[t?.status ?? "ok"],
      short: t ? short(t) : "Normal",
      from: t?.from ?? null,
      to: t?.to ? `${t.both ? "\u2194" : "\u2192"} ${t.to}` : null,
      toName: t?.to ?? null,
      stretch: t?.stretch ?? null,
      between: t?.from && t.to ? count > 0 ? `${count} stop${count > 1 ? "s" : ""} between` : "No stops between" : hit.size ? `${hit.size} station${hit.size > 1 ? "s" : ""}` : null,
      since: t?.since ?? null,
      bus: t?.bus ?? false,
      shuttle: t?.shuttle ?? false,
      message: t ? t.message ?? "LTA gave no details" : null,
      loop: line.shape === "loop",
      stations: `${line.stations.length} stations`,
      first: nameOf(line, main[0]),
      last: nameOf(line, main.at(-1)),
      located: hit.size > 0,
      spans: { a0: a[0], a1: a[1], b0: b[0], b1: b[1] },
      marks,
      tint: tintOf(line),
      rows: line.shape === "loop" ? [] : stationRows(line, hit, reverse),
      tallRows: stationRows(line, hit, reverse, tallRows),
      updatedAt: now.toISOString()
    };
  }

  // runtime/module.mjs
  var capability = "satorusaka.sgbus.arrivals.v1";
  var trainsCapability = "satorusaka.sgbus.trains.v1";
  var lineCapability = "satorusaka.sgbus.train-line.v1";
  var trainsKey = "trains";
  var linePrefix = "train-line.";
  var isTrain = (key) => key === trainsKey || key.startsWith(linePrefix);
  var trainResources = [
    { key: trainsKey, label: "All MRT and LRT lines", icon: "train", capabilities: [trainsCapability] },
    ...lines.map((line) => ({ key: linePrefix + line.code, label: line.name.endsWith("LRT") ? line.name : `${line.name} Line`, icon: line.name.endsWith("LRT") ? "tram" : "subway", capabilities: [lineCapability] }))
  ];
  var base = "https://datamall2.mytransport.sg/ltaodataservice";
  var day2 = 24 * 60 * 60 * 1e3;
  var pageSize = 500;
  var maxOptions = 50;
  var parallel = 4;
  var pagesPerRefresh = 8;
  var LtaError = class extends Error {
    constructor(message, status) {
      super(message);
      this.status = status;
    }
    get rejectedKey() {
      return this.status === 401 || this.status === 403;
    }
  };
  async function get(ctx, path) {
    const response = await ctx.fetch(`${base}/${path}`, { headers: { AccountKey: ctx.secret("accountKey"), accept: "application/json" } });
    if (!response.ok) throw new LtaError(`LTA DataMall answered ${response.status}`, response.status);
    try {
      return await response.json();
    } catch {
      throw new LtaError("LTA DataMall sent something that is not JSON", response.status);
    }
  }
  var rows = (body) => Array.isArray(body?.value) ? body.value : [];
  async function pool(items, task) {
    const out = new Array(items.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(parallel, items.length) }, async () => {
      while (next < items.length) {
        const index2 = next++;
        out[index2] = await task(items[index2], index2);
      }
    }));
    return out;
  }
  async function allStops(ctx) {
    const out = [];
    for (let page = 0; page < 40; page += parallel) {
      const pages = await pool(Array.from({ length: parallel }, (_, offset) => page + offset), (index2) => get(ctx, `BusStops?$skip=${index2 * pageSize}`).then(rows));
      for (const list of pages) for (const stop of list) {
        out.push({ BusStopCode: stop.BusStopCode, RoadName: stop.RoadName, Description: stop.Description, Latitude: stop.Latitude, Longitude: stop.Longitude });
      }
      if (pages.some((list) => list.length < pageSize)) return out;
    }
    return out;
  }
  var compactRoute = (row) => ({
    ServiceNo: row.ServiceNo,
    Direction: row.Direction,
    BusStopCode: row.BusStopCode,
    WD_FirstBus: row.WD_FirstBus,
    WD_LastBus: row.WD_LastBus,
    SAT_FirstBus: row.SAT_FirstBus,
    SAT_LastBus: row.SAT_LastBus,
    SUN_FirstBus: row.SUN_FirstBus,
    SUN_LastBus: row.SUN_LastBus
  });
  var compactService = (row) => ({
    ServiceNo: row.ServiceNo,
    Direction: row.Direction,
    OriginCode: row.OriginCode,
    DestinationCode: row.DestinationCode,
    LoopDesc: row.LoopDesc
  });
  var index = null;
  var chosen = [];
  var names = /* @__PURE__ */ new Map();
  var timetable = null;
  var routes = [];
  var services = /* @__PURE__ */ new Map();
  var loading = null;
  var failures = /* @__PURE__ */ new Map();
  function useTimetable(value) {
    timetable = value;
    routes = value?.routes ?? [];
    services = new Map((value?.services ?? []).map((row) => [`${row.ServiceNo}:${row.Direction}`, row]));
  }
  var stopFrom = (code, [Description, RoadName, Latitude, Longitude]) => ({ BusStopCode: code, Description, RoadName, Latitude, Longitude });
  var reported = () => chosen;
  var placeOf = (ctx) => {
    const place = ctx.settings?.place;
    return place && Number.isFinite(place.latitude) && Number.isFinite(place.longitude) ? place : null;
  };
  async function loadStops(ctx) {
    const now = ctx.now();
    if (index && now - index.at < day2) return index;
    const saved = await ctx.store.get("stops");
    if (saved?.all && now - saved.at < day2) return index = saved;
    try {
      const all = await allStops(ctx);
      if (!all.length) throw new LtaError("LTA DataMall returned no bus stops", 200);
      index = { at: now, all: Object.fromEntries(all.map((stop) => [stop.BusStopCode, [stop.Description, stop.RoadName, stop.Latitude, stop.Longitude]])) };
      await ctx.store.set("stops", index);
      return index;
    } catch (error) {
      if (error?.rejectedKey) throw new Error("LTA DataMall turned the account key down.");
      if (!saved?.all) throw error;
      ctx.log("warn", `Bus stops: ${error.message}; using the list from ${new Date(saved.at).toISOString()}`);
      return index = saved;
    }
  }
  async function catalog(ctx) {
    const { all } = await loadStops(ctx);
    names = new Map(Object.entries(all).map(([code, [description]]) => [code, description]));
    const place = placeOf(ctx);
    chosen = [];
    for (const item of Array.isArray(ctx.settings?.stops) ? ctx.settings.stops : []) {
      const row = all[item.value];
      if (!row) {
        ctx.log("warn", `Bus stops: LTA has no stop ${item.value}`);
        continue;
      }
      const stop = stopFrom(item.value, row);
      chosen.push({ stop, metres: place ? Math.round(distance(place, { latitude: stop.Latitude, longitude: stop.Longitude })) : null });
    }
    useTimetable(await ctx.store.get("timetable"));
    loading = await ctx.store.get("loading") ?? null;
    return [
      ...chosen.map(({ stop, metres }) => ({ key: stop.BusStopCode, label: stopLabel(stop, metres), capabilities: [capability] })),
      ...trainResources
    ].map((resource, order) => ({ ...resource, order }));
  }
  var away = (metres) => metres < 950 ? `${Math.max(10, Math.round(metres / 10) * 10)} m` : `${(metres / 1e3).toFixed(1)} km`;
  async function options(ctx, key, { query }) {
    if (key !== "stops") return [];
    if (!index) {
      const saved = await ctx.store.get("stops");
      if (!saved?.all) throw new Error("Bus stops are still loading. Try again in a moment.");
      index = saved;
    }
    const words2 = String(query ?? "").trim().toLowerCase();
    const place = placeOf(ctx);
    if (!words2 && !place) return [];
    const found = [];
    for (const code in index.all) {
      const [description, road, latitude, longitude] = index.all[code];
      if (words2 && !code.startsWith(words2) && !String(description).toLowerCase().includes(words2) && !String(road).toLowerCase().includes(words2)) continue;
      const name = String(description).toLowerCase();
      const rank2 = code === words2 ? 0 : code.startsWith(words2) ? 1 : name.startsWith(words2) ? 2 : 3;
      found.push({ code, description, road, rank: rank2, metres: place ? distance(place, { latitude, longitude }) : 0 });
    }
    if (place) found.sort((a, b) => a.metres - b.metres);
    else found.sort((a, b) => a.rank - b.rank || (String(a.description) < String(b.description) ? -1 : String(a.description) > String(b.description) ? 1 : 0) || (a.code < b.code ? -1 : 1));
    return found.slice(0, maxOptions).map((stop) => ({
      value: stop.code,
      label: String(stop.description || "Bus stop").slice(0, 120),
      ...stop.road ? { detail: String(stop.road).slice(0, 120) } : {},
      ...place ? { meta: away(stop.metres) } : {},
      ...place && !words2 ? { group: "Nearest first" } : {}
    }));
  }
  async function refreshTrains(ctx, keys) {
    const now = new Date(ctx.now());
    const capabilityOf = (key) => key === trainsKey ? trainsCapability : lineCapability;
    try {
      const troubles = readAlerts(await get(ctx, "TrainServiceAlerts"), now);
      failures.set(trainsKey, 0);
      return keys.map((key) => ({
        key,
        capability: capabilityOf(key),
        value: key === trainsKey ? trainsReport(troubles, now) : lineReport(key.slice(linePrefix.length), troubles, now)
      }));
    } catch (error) {
      const count = (failures.get(trainsKey) ?? 0) + 1;
      failures.set(trainsKey, count);
      if (count === 1) ctx.log("warn", `Trains: ${error?.rejectedKey ? "LTA DataMall turned the account key down." : error.message}`);
      return count >= 3 ? keys.map((key) => ({ key, capability: capabilityOf(key), value: null })) : [];
    }
  }
  async function refresh(ctx, keys) {
    const now = new Date(ctx.now());
    const byCode = new Map(reported().map(({ stop }) => [stop.BusStopCode, stop]));
    const trainKeys = keys.filter(isTrain), tasks = [...keys.filter((key) => !isTrain(key)), ...trainKeys.length ? [trainsKey] : []];
    const reports = await pool(tasks, async (key) => {
      if (key === trainsKey) return refreshTrains(ctx, trainKeys);
      const stop = byCode.get(key);
      if (!stop) return { key, capability, value: null };
      try {
        const arrival = await get(ctx, `v3/BusArrival?BusStopCode=${encodeURIComponent(key)}`);
        failures.set(key, 0);
        return { key, capability, value: boardReport({ stop, arrival, routes, services, names, now }) };
      } catch (error) {
        const count = (failures.get(key) ?? 0) + 1;
        failures.set(key, count);
        if (count === 1) ctx.log("warn", `Stop ${key}: ${error?.rejectedKey ? "LTA DataMall turned the account key down." : error.message}`);
        return count >= 3 ? { key, capability, value: null } : null;
      }
    });
    await loadTimetable(ctx).catch((error) => ctx.log("warn", `Timetable: ${error.message}`));
    return reports.flat().filter(Boolean);
  }
  async function loadTimetable(ctx) {
    const now = ctx.now();
    const wanted = new Set(reported().map(({ stop }) => stop.BusStopCode));
    const covered = (codes) => [...wanted].every((code) => codes?.includes(code));
    if (loading && !covered(loading.codes)) loading = null;
    if (!loading) {
      if (timetable && now - timetable.at < day2 && covered(timetable.codes)) return;
      loading = { at: now, codes: [...wanted], dataset: "services", page: 0, routes: [], services: [] };
    }
    const pages = Array.from({ length: pagesPerRefresh }, (_, offset) => loading.page + offset);
    const dataset = loading.dataset === "services" ? "BusServices" : "BusRoutes";
    const fetched = await pool(pages, (page) => get(ctx, `${dataset}?$skip=${page * pageSize}`).then(rows));
    let done = false;
    for (const list of fetched) {
      if (loading.dataset === "services") loading.services.push(...list.map(compactService));
      else for (const row of list) if (loading.codes.includes(row.BusStopCode)) loading.routes.push(compactRoute(row));
      if (list.length < pageSize) {
        done = true;
        break;
      }
    }
    loading.page += pagesPerRefresh;
    if (done && loading.dataset === "services") loading = { ...loading, dataset: "routes", page: 0 };
    else if (done || loading.page >= 200) {
      const next = { at: loading.at, codes: loading.codes, routes: loading.routes, services: loading.services };
      await ctx.store.set("timetable", next);
      await ctx.store.delete("loading");
      useTimetable(next);
      loading = null;
      ctx.log("info", `Timetable loaded: ${next.services.length} services, ${next.routes.length} routes at the listed stops`);
      return;
    }
    await ctx.store.set("loading", loading);
  }
  return __toCommonJS(module_exports);
})();
