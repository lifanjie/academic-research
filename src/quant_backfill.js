"use strict";

/**
 * P0 开放许可历史底座：证券主数据、交易日历、全历史不复权日线与后复权因子。
 *
 * - 唯一上游入口是已启用的 BaoStockProvider（串行/日预算/冷却/黑名单由 bridge 控制）。
 * - 大数据集使用 quant_lake 的不可变 parts；按代码和缺失日期段增量，不重写旧部件。
 * - 成功抓取先落 staging，再发布 raw/adj 两个部件；manifest.coverage 是“已发布”的事实，
 *   staging 只是断点恢复缓冲。不会把失败/未完成代码声称为已覆盖。
 */
const fs = require("fs");
const path = require("path");
const lake = require("./quant_lake.js");

const P0_EARLIEST = "1990-01-01";
const P0_KINDS = ["raw", "adj"];
const DEFAULT_CHUNK_YEARS = 10;

function isoDate(d) { return d.toISOString().slice(0, 10); }
function addDays(date, n) {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return isoDate(d);
}
function isDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")); }
function maxDate(a, b) { return !a ? b || null : !b ? a : (a >= b ? a : b); }
function safeCode(code) { return String(code).toLowerCase().replace(/[^a-z0-9]/g, "_"); }
function chunkRanges(start, end, years = DEFAULT_CHUNK_YEARS) {
  const out = [];
  if (!isDate(start) || !isDate(end) || start > end) return out;
  const span = Math.max(1, Math.min(30, Math.trunc(Number(years) || DEFAULT_CHUNK_YEARS)));
  let cur = start;
  while (cur <= end) {
    const y = Number(cur.slice(0, 4));
    const chunkEndYear = String(y + span - 1).padStart(4, "0");
    const candidate = `${chunkEndYear}-12-31`;
    const next = candidate < end ? candidate : end;
    out.push([cur, next]);
    if (next >= end) break;
    const nd = new Date(`${next}T00:00:00.000Z`); nd.setUTCDate(nd.getUTCDate() + 1);
    cur = isoDate(nd);
  }
  return out;
}

function shanghaiYesterday(now = new Date()) {
  const sh = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  sh.setUTCDate(sh.getUTCDate() - 1);
  return isoDate(sh);
}

function jobDir(lakeDir, jobId) { return path.join(lakeDir, "_jobs", jobId); }
function stagingPath(lakeDir, jobId, code) { return path.join(jobDir(lakeDir, jobId), "staging", `${safeCode(code)}.json`); }

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
}

function readJob(lakeDir, jobId) {
  try { return JSON.parse(fs.readFileSync(path.join(jobDir(lakeDir, jobId), "state.json"), "utf8")); }
  catch (err) { return null; }
}

function coverageFor(manifest, dataset, kind) {
  const ds = manifest.datasets[dataset];
  if (!ds || !Array.isArray(ds.coverage)) return {};
  const out = {};
  for (const c of ds.coverage || []) {
    if (!c || c.kind !== kind || c.source !== "baostock" || !c.code) continue;
    const end = c.end && isDate(c.end) ? c.end : null;
    if (!end) continue;
    if (!out[c.code] || end > out[c.code]) out[c.code] = end;
  }
  return out;
}

function calendarRows(rawRows, asOf) {
  const rows = [];
  for (const r of rawRows || []) {
    const date = String(r.date || "").slice(0, 10);
    if (!isDate(date) || date > asOf) continue;
    rows.push({
      exchange: "CN", date, is_open: Boolean(r.is_open),
      is_last_of_week: Boolean(r.is_last_of_week), is_last_of_month: Boolean(r.is_last_of_month),
      is_last_of_quarter: Boolean(r.is_last_of_quarter), is_last_of_year: Boolean(r.is_last_of_year),
    });
  }
  return rows;
}

/**
 * 获取全量证券基本资料（含退市样本，若来源提供）和从 1990 起的交易日历。
 * 只读取来源，不推断缺失的交易所/北交所范围。
 */
async function prepareP0Base({ lakeDir, provider, asOf, now, minYear = 1990 }) {
  if (!provider || typeof provider.fetchInstrumentHistory !== "function" || typeof provider.fetch !== "function") {
    throw new Error("prepareP0Base 需要 provider.fetchInstrumentHistory / provider.fetch");
  }
  const dir = path.resolve(lakeDir);
  const thisYear = Number((asOf || shanghaiYesterday()).slice(0, 4));
  if (!Number.isFinite(thisYear) || thisYear < minYear) throw new Error("asOf 年份无效");
  if (asOf && !isDate(asOf)) throw new Error("asOf 须为 YYYY-MM-DD");
  const instrumentRaw = await provider.fetchInstrumentHistory();
  const fetchAt = new Date(now ? now() : Date.now()).toISOString();
  const instruments = (instrumentRaw || []).map((r) => ({
    code: r.code, name: r.name || null, security_type: r.security_type || "stock", exchange: r.exchange || String(r.code).slice(0, 2),
    board: r.board || null, list_date: r.list_date || null, delist_date: r.delist_date || null, status: r.status || null,
    source: provider.name, authorization: "open-licensed", authorization_ref: provider.authorizationRef || null,
    fetched_at: fetchAt, revision: 0,
  }));
  const dates = [];
  for (let y = minYear; y <= thisYear; y++) {
    const res = await provider.fetch("tradeCalendar", { year: String(y), limit: 1000 });
    dates.push(...calendarRows((res && res.data && res.data.rows) || [], asOf || `${thisYear}-12-31`));
  }
  const uniqueDates = Array.from(new Map(dates.map((r) => [r.date, r])).values()).sort((a, b) => a.date.localeCompare(b.date));
  if (!instruments.length) throw new Error("证券主数据为空；不写入空数据集");
  if (!uniqueDates.length || !uniqueDates.some((r) => r.is_open)) throw new Error("交易日历为空；不写入空数据集");
  const chosenAsOf = asOf || (() => {
    const y = shanghaiYesterday(now ? now() : new Date());
    const open = uniqueDates.filter((r) => r.is_open && r.date <= y);
    if (!open.length) throw new Error("交易日历中没有已结束的开市日");
    return open[open.length - 1].date;
  })();
  const openDates = new Set(uniqueDates.filter((r) => r.is_open).map((r) => r.date));
  if (!openDates.has(chosenAsOf)) throw new Error(`asOf ${chosenAsOf} 不是所载交易日历的开市日`);
  if (chosenAsOf > shanghaiYesterday(now ? now() : new Date())) throw new Error("asOf 必须是已结束且稳定的交易日，不能是当日/未来");
  const calRows = uniqueDates.filter((r) => r.date <= chosenAsOf).map((r) => ({
    ...r, source: provider.name, authorization: "open-licensed", authorization_ref: provider.authorizationRef || null,
    fetched_at: fetchAt, revision: 0,
  }));
  const wInst = await lake.writeDatasetVersion(dir, "instruments_history", instruments, { now });
  const wCal = await lake.writeDatasetVersion(dir, "trade_calendar", calRows, { now });
  return {
    ok: true, as_of: chosenAsOf, instruments: { rows: instruments.length, by_exchange: instruments.reduce((m, r) => ((m[r.exchange] = (m[r.exchange] || 0) + 1), m), {}), written: wInst.written, version: wInst.version },
    trade_calendar: { rows: calRows.length, first: calRows[0] && calRows[0].date, last: calRows[calRows.length - 1] && calRows[calRows.length - 1].date, written: wCal.written, version: wCal.version },
    snapshot_id: wCal.snapshot_id,
  };
}

async function prepareP0WithProvider({ lakeDir, asOf, now, providerOptions = {} }) {
  // lazy require，避免 plan/status 加载 Python bridge。
  const { BaostockProvider } = require("./baostock_provider.js");
  const provider = new BaostockProvider(providerOptions);
  return prepareP0Base({ lakeDir, provider, asOf, now });
}

function loadP0Inventory(manifest) {
  const inst = manifest.datasets.instruments_history;
  const cal = manifest.datasets.trade_calendar;
  if (!inst || !inst.rows) throw new Error("缺少 P0 证券主数据；请先运行 p0 prepare");
  if (!cal || !cal.rows) throw new Error("缺少 P0 交易日历；请先运行 p0 prepare");
  return { inst, cal };
}

async function readInstrumentsHistory(lakeDir, manifest) {
  const ds = (manifest || lake.loadManifest(lakeDir)).datasets.instruments_history;
  if (!ds || !ds.rows) return [];
  return lake.readDatasetRows(lakeDir, "instruments_history", { manifest });
}

async function readCalendar(lakeDir, manifest) {
  const ds = (manifest || lake.loadManifest(lakeDir)).datasets.trade_calendar;
  if (!ds || !ds.rows) return [];
  return lake.readDatasetRows(lakeDir, "trade_calendar", { manifest });
}

async function planP0({ lakeDir, asOf, chunkYears = DEFAULT_CHUNK_YEARS }) {
  const dir = path.resolve(lakeDir);
  const manifest = lake.loadManifest(dir);
  loadP0Inventory(manifest);
  if (!isDate(asOf)) throw new Error("asOf 须为 YYYY-MM-DD");
  const calendar = await readCalendar(dir, manifest);
  if (!calendar.some((r) => r.date === asOf && r.is_open)) throw new Error(`asOf ${asOf} 不是已载交易日历的开市日`);
  const instruments = (await readInstrumentsHistory(dir, manifest)).filter((r) => r.security_type === "stock");
  const rawCovered = coverageFor(manifest, "bars_daily_raw", "raw");
  const adjCovered = coverageFor(manifest, "adj_factors", "adj");
  const pending = [];
  for (const r of instruments) {
    const rawEnd = rawCovered[r.code] || null;
    const adjEnd = adjCovered[r.code] || null;
    if ((rawEnd || "") < asOf || (adjEnd || "") < asOf) {
      const needRaw = (rawEnd || "") < asOf;
      const needAdj = (adjEnd || "") < asOf;
      pending.push({ code: r.code, raw_from: needRaw ? (rawEnd ? addDays(rawEnd, 1) : P0_EARLIEST) : null, adj_from: needAdj ? (adjEnd ? addDays(adjEnd, 1) : P0_EARLIEST) : null });
    }
  }
  return {
    ok: true, as_of: asOf, provider: "baostock", dataset: ["bars_daily_raw", "adj_factors"],
    instruments_total: instruments.length, covered: instruments.length - pending.length,
    pending_codes: pending.length, pending,
    estimated_upstream_requests: pending.reduce((n, x) => n + (x.raw_from ? chunkRanges(x.raw_from, asOf, chunkYears).length : 0) + (x.adj_from ? chunkRanges(x.adj_from, asOf, chunkYears).length : 0), 0),
    chunk_years: chunkYears,
    note: "每个未覆盖/需增量的代码按 10 年窗口分段请求不复权与后复权日线；后复权因子由同区间两者计算。预算/冷却由 BaoStock bridge 强制。",
  };
}

function buildRawRows(code, provider, rawRows, fetchAt) {
  return (rawRows || []).map((r) => ({
    code, asset_type: "stock", trade_date: String(r.date || "").slice(0, 10), adjust: "none",
    open: r.open, high: r.high, low: r.low, close: r.close, pre_close: r.pre_close,
    volume: r.volume, amount: r.amount, turnover_rate: r.turnover_rate, pct_chg: r.pct_chg,
    tradestatus: r.tradestatus, source: provider.name, authorization: "open-licensed",
    authorization_ref: provider.authorizationRef || null, fetched_at: fetchAt, revision: 0,
  })).filter((r) => isDate(r.trade_date));
}

function buildFactorRows(code, provider, rawRows, hfqRows, fetchAt) {
  const rawByDate = new Map((rawRows || []).map((r) => [String(r.trade_date || r.date || "").slice(0, 10), r]));
  const out = [];
  for (const h of hfqRows || []) {
    const date = String(h.date || "").slice(0, 10);
    const r = rawByDate.get(date);
    const rawClose = Number(r && r.close);
    const hfqClose = Number(h.close);
    if (!isDate(date) || !Number.isFinite(rawClose) || rawClose === 0 || !Number.isFinite(hfqClose) || hfqClose <= 0) continue;
    out.push({
      code, trade_date: date, factor: hfqClose / rawClose, factor_type: "hfq", base_adjust: "none",
      source: provider.name, authorization: "open-licensed", authorization_ref: provider.authorizationRef || null,
      fetched_at: fetchAt, revision: 0,
    });
  }
  return out;
}

function stagingRead(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch (err) { return null; }
}
function stagingWrite(file, value) { writeJsonAtomic(file, value); }
function stagingRemove(file) { try { fs.unlinkSync(file); } catch (err) { /* absent */ } }

/**
 * 执行可续传 P0 回填。成功返回每个数据集的补齐/发布计数；任何上游错误立即停止并保留已发布部件。
 */
async function runP0({ lakeDir, provider, asOf, maxCodes, maxRequests, batchSize = 20, now, jobId, repairRanges = [], resumeAll = true }) {
  if (!provider || typeof provider.fetchDailyHistory !== "function") throw new Error("runP0 需要 provider.fetchDailyHistory");
  if (!isDate(asOf)) throw new Error("asOf 须为 YYYY-MM-DD");
  const dir = path.resolve(lakeDir);
  const chunkYears = Math.max(1, Math.min(30, Number(process.env.ACADEMIC_P0_CHUNK_YEARS) || DEFAULT_CHUNK_YEARS));
  const base = await planP0({ lakeDir: dir, asOf, chunkYears });
  const id = jobId || `p0-bars@${asOf}`;
  const stateFile = path.join(jobDir(dir, id), "state.json");
  const priorState = readJob(dir, id) || { job_id: id, as_of: asOf, created_at: new Date(now ? now() : Date.now()).toISOString(), runs: 0 };
  const state = { ...priorState, job_id: id, as_of: asOf, status: "running", updated_at: new Date().toISOString(), last_error: null, stopped_reason: null, runs: (priorState.runs || 0) + 1 };
  writeJsonAtomic(stateFile, state);
  // 显式修复区间仅由操作者指定（例如覆盖对账发现来源把某代码长历史截断）；
  // 与常规 pending 合并时优先使用修复起点，不能用它绕过登录、限流或黑名单。
  const repair = (Array.isArray(repairRanges) ? repairRanges : []).map((r) => ({
    code: String(r.code || "").toLowerCase(), raw_from: isDate(r.start) ? r.start : null, adj_from: isDate(r.start) ? r.start : null,
  })).filter((r) => /^(sh|sz|bj)\d{6}$/.test(r.code) && r.raw_from && r.raw_from <= asOf);
  const repairCodes = new Set(repair.map((r) => r.code));
  const pending = repair.length
    ? (resumeAll ? [...repair, ...base.pending.filter((p) => !repairCodes.has(p.code))] : repair)
    : base.pending;
  const capCodes = Number.isInteger(maxCodes) && maxCodes > 0 ? maxCodes : pending.length;
  const capRequests = Number.isInteger(maxRequests) && maxRequests > 0 ? maxRequests : Number.MAX_SAFE_INTEGER;
  let requests = 0;
  let selected = 0;
  let completed = 0;
  let stoppedReason = null;
  const errors = [];
  const fetchedAt = new Date(now ? now() : Date.now()).toISOString();
  let batch = [];
  let rawCovered = coverageFor(lake.loadManifest(dir), "bars_daily_raw", "raw");
  let adjCovered = coverageFor(lake.loadManifest(dir), "adj_factors", "adj");

  const flush = async () => {
    if (!batch.length) return;
    const nowFn = () => new Date(fetchedAt);
    const rawRows = batch.flatMap((x) => x.rawRows);
    const factorRows = batch.flatMap((x) => x.factorRows);
    const rawCov = batch.filter((x) => x.raw_from).map((x) => ({ source: provider.name, code: x.code, start: x.raw_from, end: asOf, kind: "raw", job_id: id, fetched_at: fetchedAt }));
    const adjCov = batch.filter((x) => x.adj_from).map((x) => ({ source: provider.name, code: x.code, start: x.adj_from, end: asOf, kind: "adj", job_id: id, fetched_at: fetchedAt }));
    if (rawRows.length) await lake.addDatasetPart(dir, "bars_daily_raw", rawRows, { coverage: rawCov, now: nowFn });
    else if (rawCov.length) await lake.addDatasetCoverage(dir, "bars_daily_raw", rawCov, { now: nowFn });
    if (factorRows.length) await lake.addDatasetPart(dir, "adj_factors", factorRows, { coverage: adjCov, now: nowFn });
    else if (adjCov.length) await lake.addDatasetCoverage(dir, "adj_factors", adjCov, { now: nowFn });
    // 空结果只记录“已检查区间”，不虚增 bars 行。
    const emptyCodes = batch.filter((x) => !x.rawRows.length && x.raw_from).map((x) => x.code);
    if (emptyCodes.length) {
      const emptyFile = path.join(jobDir(dir, id), "empty.json");
      const prev = stagingRead(emptyFile) || { empty_codes: [] };
      for (const c of emptyCodes) if (!prev.empty_codes.includes(c)) prev.empty_codes.push(c);
      prev.updated_at = fetchedAt;
      writeJsonAtomic(emptyFile, prev);
    }
    for (const x of batch) {
      rawCovered[x.code] = asOf;
      adjCovered[x.code] = asOf;
      stagingRemove(stagingPath(dir, id, x.code));
    }
    completed += batch.length;
    batch = [];
  };

  const fetchOne = async (p) => {
    const code = p.code;
    const stageFile = stagingPath(dir, id, code);
    let staged = stagingRead(stageFile) || null;
    const rawStart = p.raw_from;
    const adjStart = p.adj_from;
    let rawRows;
    const fetchRange = async (startDate, endDate, adjustflag) => {
      const out = [];
      for (const [s, e] of chunkRanges(startDate, endDate, chunkYears)) {
        if (requests + 1 > capRequests) throw Object.assign(new Error("MAX_REQUESTS"), { code: "MAX_REQUESTS" });
        requests += 1;
        const part = await provider.fetchDailyHistory(code, { start_date: s, end_date: e, adjustflag });
        out.push(...(part || []));
      }
      return out;
    };
    if (rawStart) {
      const raw = await fetchRange(rawStart, asOf, "3");
      rawRows = buildRawRows(code, provider, raw, fetchedAt);
    } else {
      rawRows = staged && Array.isArray(staged.rawRows) ? staged.rawRows : null;
      if (!rawRows && adjStart) throw Object.assign(new Error("缺少 raw staging，无法在已发布 raw 基础上补算复权因子"), { code: "MISSING_RAW_STAGING" });
    }
    let factorRows = [];
    if (adjStart) {
      const hfq = await fetchRange(adjStart, asOf, "1");
      factorRows = buildFactorRows(code, provider, rawRows || [], hfq, fetchedAt);
    }
    const record = { code, raw_from: rawStart, adj_from: adjStart, rawRows: rawStart ? rawRows : [], factorRows };
    if (rawStart || adjStart) {
      const prev = staged || {};
      stagingWrite(stageFile, {
        code, as_of: asOf, raw_from: (prev.raw_from && prev.raw_from < (rawStart || "9999")) ? prev.raw_from : rawStart,
        adj_from: (prev.adj_from && prev.adj_from < (adjStart || "9999")) ? prev.adj_from : adjStart,
        rawRows: rawStart ? rawRows : (prev.rawRows || []),
        fetched_at: fetchedAt,
      });
    }
    return record;
  };

  try {
    for (const p of pending) {
      if (selected >= capCodes) { stoppedReason = "MAX_CODES"; break; }
      if (requests >= capRequests) { stoppedReason = "MAX_REQUESTS"; break; }
      const needCalls = (p.raw_from ? chunkRanges(p.raw_from, asOf, chunkYears).length : 0) + (p.adj_from ? chunkRanges(p.adj_from, asOf, chunkYears).length : 0);
      if (requests + needCalls > capRequests) { stoppedReason = "MAX_REQUESTS"; break; }
      let record;
      try {
        // 若上次 raw 部件已发布但 adj 未发布，先不覆盖同区间的 raw；fetchOne 会复用 staging 的 rawRows。
        record = await fetchOne(p);
      } catch (err) {
        if (err && err.code === "MAX_REQUESTS") { stoppedReason = "MAX_REQUESTS"; break; }
        errors.push(`${p.code}: ${err && err.code ? err.code + " " : ""}${err && err.message ? err.message : String(err)}`.slice(0, 500));
        stoppedReason = (err && err.code) || "UPSTREAM_ERROR";
        break;
      }
      selected += 1;
      batch.push(record);
      if (batch.length >= batchSize) await flush();
    }
    await flush();
  } catch (err) {
    errors.push(`${err && err.code ? err.code + " " : ""}${err && err.message ? err.message : String(err)}`.slice(0, 500));
    stoppedReason = (err && err.code) || "FLUSH_ERROR";
  }

  const statusAfter = stoppedReason ? "paused" : "completed";
  state.status = statusAfter;
  state.stopped_reason = stoppedReason;
  state.last_error = errors[0] || null;
  state.updated_at = new Date().toISOString();
  state.requests_last_run = requests;
  writeJsonAtomic(stateFile, state);
  const after = await planP0({ lakeDir: dir, asOf, chunkYears });
  return {
    ok: errors.length === 0, job_id: id, as_of: asOf, status: statusAfter, stopped_reason: stoppedReason,
    requests_this_run: requests, codes_processed_this_run: completed, errors,
    pending_before: pending.length, pending_after: after.pending_codes, estimated_upstream_requests_remaining: after.estimated_upstream_requests,
    datasets: {
      bars_daily_raw: { rows: lake.loadManifest(dir).datasets.bars_daily_raw?.rows || 0, parts: lake.loadManifest(dir).datasets.bars_daily_raw?.parts?.length || 0 },
      adj_factors: { rows: lake.loadManifest(dir).datasets.adj_factors?.rows || 0, parts: lake.loadManifest(dir).datasets.adj_factors?.parts?.length || 0 },
    },
  };
}

async function statusP0({ lakeDir, asOf }) {
  const dir = path.resolve(lakeDir);
  const manifest = lake.loadManifest(dir);
  const inst = manifest.datasets.instruments_history;
  const cal = manifest.datasets.trade_calendar;
  const raw = manifest.datasets.bars_daily_raw;
  const adj = manifest.datasets.adj_factors;
  const rawCov = coverageFor(manifest, "bars_daily_raw", "raw");
  const adjCov = coverageFor(manifest, "adj_factors", "adj");
  const codes = inst && inst.rows ? (await readInstrumentsHistory(dir, manifest)).filter((r) => r.security_type === "stock").map((r) => r.code) : [];
  const target = isDate(asOf) ? asOf : (cal && cal.rows ? (await readCalendar(dir, manifest)).filter((r) => r.is_open).map((r) => r.date).sort().at(-1) : null);
  const doneRaw = codes.filter((c) => target && (rawCov[c] || "") >= target).length;
  const doneAdj = codes.filter((c) => target && (adjCov[c] || "") >= target).length;
  return {
    ok: true, lake_dir: dir, snapshot_id: manifest.snapshot_id, target_as_of: target,
    instruments: inst ? { rows: inst.rows, by_exchange: (await readInstrumentsHistory(dir, manifest)).filter((r) => r.security_type === "stock").reduce((m, r) => ((m[r.exchange] = (m[r.exchange] || 0) + 1), m), {}) } : null,
    trade_calendar: cal ? { rows: cal.rows } : null,
    bars_daily_raw: raw ? { rows: raw.rows, parts: raw.parts?.length || 0, codes_covered: doneRaw } : null,
    adj_factors: adj ? { rows: adj.rows, parts: adj.parts?.length || 0, codes_covered: doneAdj } : null,
    instruments_total: codes.length, complete: codes.length > 0 && doneRaw === codes.length && doneAdj === codes.length,
    note: "covered 表示请求检查过的代码区间；空结果/停牌不会产生零值行。实际记录数/缺口以数据和覆盖报告为准。",
  };
}

module.exports = { P0_EARLIEST, DEFAULT_CHUNK_YEARS, chunkRanges, prepareP0Base, prepareP0WithProvider, planP0, runP0, statusP0, coverageFor, shanghaiYesterday, buildRawRows, buildFactorRows };
