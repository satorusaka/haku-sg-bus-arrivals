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
    extraCodes: () => extraCodes,
    refresh: () => refresh
  });

  // adapter/board.mjs
  var sgt = 8 * 60 * 60 * 1e3;
  var minute = 60 * 1e3;
  function distance(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.latitude - a.latitude) * rad;
    const dLon = (b.longitude - a.longitude) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * 63710088e-1 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function nearestStops(stops, place, count) {
    return stops.filter((stop) => Number.isFinite(stop.Latitude) && Number.isFinite(stop.Longitude) && (stop.Latitude !== 0 || stop.Longitude !== 0)).map((stop) => ({ stop, metres: distance(place, { latitude: stop.Latitude, longitude: stop.Longitude }) })).sort((a, b) => a.metres - b.metres || a.stop.BusStopCode.localeCompare(b.stop.BusStopCode)).slice(0, count);
  }
  var tidy = (text, max = 64) => String(text ?? "").replace(/[\p{Cc}\p{Cs}]/gu, "").replace(/\s+/g, " ").trim().slice(0, max);
  function stopLabel(stop, metres) {
    const away = metres < 950 ? `${Math.max(10, Math.round(metres / 10) * 10)} m` : `${(metres / 1e3).toFixed(1)} km`;
    return tidy(`${tidy(stop.Description) || "Bus stop"} \xB7 ${stop.BusStopCode} \xB7 ${away}`, 120);
  }
  function clock(now) {
    const local = new Date(now.getTime() + sgt);
    const day2 = local.getUTCDay();
    return { minutes: local.getUTCHours() * 60 + local.getUTCMinutes(), day: day2 === 0 ? "SUN" : day2 === 6 ? "SAT" : "WD" };
  }
  var hhmm = (value) => /^\d{4}$/.test(value ?? "") ? Number(value.slice(0, 2)) * 60 + Number(value.slice(2)) : null;
  function operating(row, now) {
    const { minutes, day: day2 } = clock(now);
    const yesterday = clock(new Date(now.getTime() - 24 * 60 * minute)).day;
    const window = (first, last, at) => {
      if (first === null || last === null) return null;
      if (first <= last) return at >= first - 10 && at <= last + 10;
      return at >= first - 10 || at <= last + 10;
    };
    const today = window(hhmm(row[`${day2}_FirstBus`]), hhmm(row[`${day2}_LastBus`]), minutes);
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
    for (let index = 0; index < Math.min(x.length, y.length); index++) {
      const [p, q] = [x[index], y[index]];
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
    const nameOf = (code) => tidy(names2.get(code)) || code || "";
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
      const destination = loop ? tidy(info?.LoopDesc) || nameOf(next.DestinationCode) : nameOf(next?.DestinationCode);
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
        destination: (loop ? tidy(info.LoopDesc) || nameOf(info.DestinationCode) : nameOf(info?.DestinationCode)) || "Bus",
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
      updatedAt: now.toISOString()
    };
  }
  function statusWithout(rows2, now) {
    const states = rows2.map((row) => operating(row, now));
    if (states.includes(true)) return "noEstimate";
    if (states.length && states.every((state) => state === false)) return "notInOperation";
    return "noEstimate";
  }

  // runtime/module.mjs
  var capability = "satorusaka.sgbus.arrivals.v1";
  var base = "https://datamall2.mytransport.sg/ltaodataservice";
  var day = 24 * 60 * 60 * 1e3;
  var pageSize = 500;
  var nearby = 20;
  var parallel = 4;
  var pagesPerRefresh = 8;
  var movedMetres = 100;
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
        const index = next++;
        out[index] = await task(items[index], index);
      }
    }));
    return out;
  }
  async function allStops(ctx) {
    const out = [];
    for (let page = 0; page < 40; page += parallel) {
      const pages = await pool(Array.from({ length: parallel }, (_, offset) => page + offset), (index) => get(ctx, `BusStops?$skip=${index * pageSize}`).then(rows));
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
  function far(a, b) {
    const rad = Math.PI / 180;
    const dy = (a.latitude - b.latitude) * 111320;
    const dx = (a.longitude - b.longitude) * 111320 * Math.cos(a.latitude * rad);
    return Math.hypot(dx, dy) > movedMetres;
  }
  var listed = null;
  var extras = [];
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
  var maxExtras = 10;
  function extraCodes(setting) {
    const codes = typeof setting === "string" ? setting.match(/\b\d{5}\b/g) ?? [] : [];
    return [...new Set(codes)].slice(0, maxExtras);
  }
  var stopFrom = (code, [Description, RoadName, Latitude, Longitude]) => ({ BusStopCode: code, Description, RoadName, Latitude, Longitude });
  var reported = () => [...extras, ...(listed?.stops ?? []).filter(({ stop }) => !extras.some((extra) => extra.stop.BusStopCode === stop.BusStopCode))];
  async function catalog(ctx) {
    const home = ctx.household;
    if (!home) throw new Error("Set the household location in Haku first: the stops listed are the ones nearest it.");
    const now = ctx.now();
    const saved = await ctx.store.get("stops");
    if (saved?.all && now - saved.at < day && !far(saved.place, home)) listed = saved;
    else {
      try {
        const all = await allStops(ctx);
        if (!all.length) throw new LtaError("LTA DataMall returned no bus stops", 200);
        const nearest = nearestStops(all, home, nearby).map(({ stop, metres }) => ({ stop, metres: Math.round(metres) }));
        listed = {
          at: now,
          place: { latitude: home.latitude, longitude: home.longitude },
          stops: nearest,
          all: Object.fromEntries(all.map((stop) => [stop.BusStopCode, [stop.Description, stop.RoadName, stop.Latitude, stop.Longitude]]))
        };
        await ctx.store.set("stops", listed);
      } catch (error) {
        if (error?.rejectedKey) throw new Error("LTA DataMall turned the account key down.");
        if (!saved?.all || far(saved.place, home)) throw error;
        ctx.log("warn", `Bus stops: ${error.message}; using the list from ${new Date(saved.at).toISOString()}`);
        listed = saved;
      }
    }
    names = new Map(Object.entries(listed.all).map(([code, [description]]) => [code, description]));
    extras = [];
    for (const code of extraCodes(ctx.settings?.extraStops)) {
      const row = listed.all[code];
      if (!row) {
        ctx.log("warn", `Extra bus stops: LTA has no stop ${code}`);
        continue;
      }
      const stop = stopFrom(code, row);
      extras.push({ stop, metres: Math.round(distance(home, { latitude: stop.Latitude, longitude: stop.Longitude })) });
    }
    useTimetable(await ctx.store.get("timetable"));
    loading = await ctx.store.get("loading") ?? null;
    return reported().map(({ stop, metres }, order) => ({ key: stop.BusStopCode, label: stopLabel(stop, metres), capabilities: [capability], order }));
  }
  async function refresh(ctx, keys) {
    const now = new Date(ctx.now());
    const byCode = new Map(reported().map(({ stop }) => [stop.BusStopCode, stop]));
    const reports = await pool(keys, async (key) => {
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
    return reports.filter(Boolean);
  }
  async function loadTimetable(ctx) {
    const now = ctx.now();
    const wanted = new Set(reported().map(({ stop }) => stop.BusStopCode));
    const covered = (codes) => [...wanted].every((code) => codes?.includes(code));
    if (loading && !covered(loading.codes)) loading = null;
    if (!loading) {
      if (timetable && now - timetable.at < day && covered(timetable.codes)) return;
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
