"use strict";

/**
 * 多源容灾与交叉校验核心（只读、零副作用）。
 *
 * - fetchWithFailover：按候选顺序依次尝试已启用 provider；某个源失败（限流/网络/上游错误）
 *   时自动切换到下一个源，返回实际成功源与全部尝试记录；不做无限重试、不绕过访问控制。
 * - crossCheck：同一 capability/params 向 ≥2 个源取数，按项目主键 keyFor 对齐，
 *   对同名数值字段按绝对/相对容差比较，输出一致率与差异明细；不覆盖、不写入归档。
 * - 所有 provider 经过 ProviderService 合规门禁（synthetic / open-licensed + authorizationRef）。
 * - 路由与容差来自 config/source_policy.json（可用 options.sources / options.tolerance 覆盖）。
 */

const fs = require("fs");
const path = require("path");
const { ProviderService } = require("./service");
const { keyFor } = require("./aggregator");
const { AccumulationStore, isAccumulable } = require("./accumulation");

const NON_RETRYABLE = new Set(["INVALID_PARAM"]);
const DEFAULT_TOLERANCE = { abs_tol: 1e-6, rel_tol: 1e-6, max_discrepancies: 200 };

// —— 源健康度记忆（降权，不剔除）——
// 连续失败达到阈值后，该源在冷却窗口内被排到候选顺序末尾：仍保留被尝试的机会，
// 但健康的源先上，避免每次都先撞同一个正在限流/故障的上游。
// 这些错误不算「源不健康」：请求本身写错（INVALID_PARAM）、源未加载、源未声明该能力。
const HEALTH_NEUTRAL_ERRORS = new Set(["INVALID_PARAM", "SOURCE_NOT_AVAILABLE", "CAPABILITY_NOT_SUPPORTED"]);
const DEFAULT_HEALTH = {
  enabled: true,
  failure_threshold: 2,      // 连续失败多少次后降权
  cooldown_ms: 60 * 1000,    // 降权持续多久
  max_cooldown_ms: 30 * 60 * 1000, // 反复失败时冷却上限（指数退避）
};
// 交叉校验字段归一化（只影响比较，不改写归档/Provider 原始行）：
// - fullwidth_to_halfwidth：全角 ASCII 等价字符（U+FF01–U+FF5E）与全角空格转半角；
// - strip_name_colon_prefix：字符串以「同行的 name 字段 + ":"/"："」开头时去掉该前缀（如主通道公告标题 "贵州茅台:贵州茅台2026年…" → "贵州茅台2026年…"）。
const SUPPORTED_FIELD_NORMALIZERS = ["fullwidth_to_halfwidth", "strip_name_colon_prefix"];

function toHalfwidth(value) {
  return String(value)
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\u3000/g, " ");
}

function applyFieldNormalizers(rules, value, row) {
  if (value === null || value === undefined || typeof value !== "string") return value;
  const list = Array.isArray(rules) ? rules : [rules];
  let out = value;
  for (const rule of list) {
    if (rule === "fullwidth_to_halfwidth") {
      out = toHalfwidth(out);
    } else if (rule === "strip_name_colon_prefix") {
      const names = [];
      if (row && row.name !== undefined && row.name !== null) {
        const n = String(row.name);
        names.push(n, toHalfwidth(n));
      }
      for (const name of names) {
        let stripped = false;
        for (const sep of [":", "："]) {
          const prefix = name + sep;
          if (name && out.startsWith(prefix)) { out = out.slice(prefix.length); stripped = true; break; }
        }
        if (stripped) break;
      }
    }
  }
  return out;
}

function loadSourcePolicy(root) {
  const base = root || path.resolve(__dirname, "..");
  const file = path.join(base, "config", "source_policy.json");
  const empty = { version: 1, defaults: { ...DEFAULT_TOLERANCE }, order: {}, crosscheck: {}, field_tolerances: {}, fields: {}, params: {}, equivalents: {}, key_fields: {}, normalize: {} };
  if (!fs.existsSync(file)) return empty;
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("source_policy.json 必须是对象");
  const pickMap = (name) => {
    const src = raw[name] === undefined ? {} : raw[name];
    if (!src || typeof src !== "object" || Array.isArray(src)) throw new Error(`source_policy.json 的 ${name} 必须是对象`);
    const out = {};
    for (const [capability, list] of Object.entries(src)) {
      if (!Array.isArray(list) || list.length === 0 || list.some((x) => typeof x !== "string" || !x.trim())) {
        throw new Error(`source_policy.json 的 ${name}.${capability} 必须是非空字符串数组`);
      }
      out[capability] = list.map((x) => x.trim());
    }
    return out;
  };
  const d = raw.defaults && typeof raw.defaults === "object" && !Array.isArray(raw.defaults) ? raw.defaults : {};
  const fields = {};
  const rawFields = raw.fields === undefined ? {} : raw.fields;
  if (!rawFields || typeof rawFields !== "object" || Array.isArray(rawFields)) throw new Error("source_policy.json 的 fields 必须是对象");
  for (const [capability, list] of Object.entries(rawFields)) {
    if (!Array.isArray(list) || list.length === 0 || list.some((x) => typeof x !== "string" || !x.trim())) {
      throw new Error(`source_policy.json 的 fields.${capability} 必须是非空字符串数组`);
    }
    fields[capability] = list.map((x) => x.trim());
  }
  const fieldTolerances = {};
  const ft = raw.field_tolerances === undefined ? {} : raw.field_tolerances;
  if (!ft || typeof ft !== "object" || Array.isArray(ft)) throw new Error("source_policy.json 的 field_tolerances 必须是对象");
  for (const [field, spec] of Object.entries(ft)) {
    if (!spec || typeof spec !== "object" || Array.isArray(spec)) throw new Error(`source_policy.json 的 field_tolerances.${field} 必须是对象`);
    const clean = {};
    for (const k of ["abs_tol", "rel_tol"]) {
      if (spec[k] !== undefined) {
        if (typeof spec[k] !== "number" || !Number.isFinite(spec[k]) || spec[k] < 0) throw new Error(`field_tolerances.${field}.${k} 必须是非负数`);
        clean[k] = spec[k];
      }
    }
    fieldTolerances[field] = clean;
  }
  // params：按 capability 指定交叉校验/巡检的默认取数参数（例如 macro 需要 limit=60 才能覆盖完整月份）
  const params = {};
  const rawParams = raw.params === undefined ? {} : raw.params;
  if (!rawParams || typeof rawParams !== "object" || Array.isArray(rawParams)) throw new Error("source_policy.json 的 params 必须是对象");
  for (const [capability, value] of Object.entries(rawParams)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`source_policy.json 的 params.${capability} 必须是对象`);
    params[capability] = { ...value };
  }
  // equivalents：不同来源指标命名空间不同但口径可对齐时，定义“规范指标”投影（只用于交叉校验，不改写归档行）
  const equivalents = {};
  const rawEq = raw.equivalents === undefined ? {} : raw.equivalents;
  if (!rawEq || typeof rawEq !== "object" || Array.isArray(rawEq)) throw new Error("source_policy.json 的 equivalents 必须是对象");
  for (const [capability, groups] of Object.entries(rawEq)) {
    if (!Array.isArray(groups) || groups.length === 0) throw new Error(`source_policy.json 的 equivalents.${capability} 必须是非空数组`);
    const seen = new Set();
    equivalents[capability] = groups.map((g, i) => {
      const where = `equivalents.${capability}[${i}]`;
      if (!g || typeof g !== "object" || Array.isArray(g)) throw new Error(`source_policy.json 的 ${where} 必须是对象`);
      if (typeof g.id !== "string" || !g.id.trim() || g.id.includes("|")) throw new Error(`source_policy.json 的 ${where}.id 必须是非空字符串且不能包含 |`);
      const id = g.id.trim();
      if (seen.has(id)) throw new Error(`source_policy.json 的 ${where}.id 重复：${id}`);
      seen.add(id);
      if (typeof g.unit !== "string" || !g.unit.trim()) throw new Error(`source_policy.json 的 ${where}.unit 必须是非空字符串`);
      const group = { id, unit: g.unit.trim(), members: [] };
      for (const k of ["rel_tol", "abs_tol"]) {
        if (g[k] !== undefined) {
          if (typeof g[k] !== "number" || !Number.isFinite(g[k]) || g[k] < 0) throw new Error(`source_policy.json 的 ${where}.${k} 必须是非负数`);
          group[k] = g[k];
        }
      }
      if (!Array.isArray(g.members) || g.members.length < 2) throw new Error(`source_policy.json 的 ${where}.members 至少需要 2 个成员（互为对照）`);
      for (const m of g.members) {
        if (!m || typeof m !== "object" || Array.isArray(m) || typeof m.source !== "string" || !m.source.trim() || typeof m.indicator !== "string" || !m.indicator.trim()) {
          throw new Error(`source_policy.json 的 ${where}.members 每项需要非空 source/indicator`);
        }
        const periodTransform = m.period_transform === undefined ? "as_is" : m.period_transform;
        if (!["as_is", "monthly_average", "month_end"].includes(periodTransform)) {
          throw new Error(`source_policy.json 的 ${where}.members[].period_transform 仅支持 as_is/monthly_average/month_end`);
        }
        const valueTransform = m.value_transform === undefined ? "none" : m.value_transform;
        if (!["none", "reciprocal"].includes(valueTransform)) {
          throw new Error(`source_policy.json 的 ${where}.members[].value_transform 仅支持 none/reciprocal`);
        }
        if (m.min_observations !== undefined && (typeof m.min_observations !== "number" || !Number.isFinite(m.min_observations) || m.min_observations < 1)) {
          throw new Error(`source_policy.json 的 ${where}.members[].min_observations 必须是 >=1 的数字`);
        }
        group.members.push({
          source: m.source.trim(), indicator: m.indicator.trim(), period_transform: periodTransform,
          value_transform: valueTransform, min_observations: m.min_observations,
        });
      }
      return group;
    });
  }
  // key_fields：交叉校验时用指定字段子集构造对齐键（默认用 catalog 的 keyFor）。
  // 用于跨源快照日期等非关键字段不一致、但成员/实体可对齐的场景（如 indexMembership 按 index_code+code 对齐）。
  const keyFields = {};
  const rawKeyFields = raw.key_fields === undefined ? {} : raw.key_fields;
  if (!rawKeyFields || typeof rawKeyFields !== "object" || Array.isArray(rawKeyFields)) throw new Error("source_policy.json 的 key_fields 必须是对象");
  for (const [capability, list] of Object.entries(rawKeyFields)) {
    if (!Array.isArray(list) || list.length === 0 || list.some((x) => typeof x !== "string" || !x.trim())) {
      throw new Error(`source_policy.json 的 key_fields.${capability} 必须是非空字符串数组`);
    }
    keyFields[capability] = list.map((x) => x.trim());
  }
  // normalize：交叉校验时按能力/字段应用的字符串归一规则（仅用于比较，不改写原始行）。
  const normalize = {};
  const rawNormalize = raw.normalize === undefined ? {} : raw.normalize;
  if (!rawNormalize || typeof rawNormalize !== "object" || Array.isArray(rawNormalize)) throw new Error("source_policy.json 的 normalize 必须是对象");
  for (const [capability, fieldMap] of Object.entries(rawNormalize)) {
    if (!fieldMap || typeof fieldMap !== "object" || Array.isArray(fieldMap)) throw new Error(`source_policy.json 的 normalize.${capability} 必须是对象`);
    const out = {};
    for (const [field, rules] of Object.entries(fieldMap)) {
      const list = Array.isArray(rules) ? rules : [rules];
      if (list.length === 0 || list.some((x) => typeof x !== "string" || !SUPPORTED_FIELD_NORMALIZERS.includes(x.trim()))) {
        throw new Error(`source_policy.json 的 normalize.${capability}.${field} 须为非空规则数组（支持 ${SUPPORTED_FIELD_NORMALIZERS.join("/")}）`);
      }
      out[field] = list.map((x) => x.trim());
    }
    normalize[capability] = out;
  }
  return {
    version: raw.version || 1, defaults: { ...DEFAULT_TOLERANCE, ...d },
    order: pickMap("order"), crosscheck: pickMap("crosscheck"), field_tolerances: fieldTolerances, fields,
    params, equivalents, key_fields: keyFields, normalize,
  };
}

function numberOr(value, fallback) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function isNullish(v) {
  return v === null || v === undefined;
}

function monthOf(period) {
  const m = /^(\d{4}-\d{2})/.exec(String(period || ""));
  return m ? m[1] : null;
}

/**
 * 指标等价投影（只用于交叉校验，返回规范行，不写归档）：
 * 按 policy.equivalents[capability] 把某来源的原始 macro 行转换为规范指标行
 * （indicator=group.id, period=规范期, value=变换后的值, unit=group.unit）。
 * period_transform：as_is（原样，按月/日粒度保留）/ monthly_average（日度→月均值，观测数不足 min_observations 的月份视为不完整剔除）/
 * month_end（日度→每月最后一个观测，最新一个月保守剔除，避免把月中值当期末值）。
 * value_transform：none / reciprocal（取倒数，例如 USD/欧元 ↔ 欧元/USD）。
 */
function projectEquivalentRows(source, rows, groups) {
  const out = [];
  for (const group of groups || []) {
    if (!group || !Array.isArray(group.members)) continue;
    for (const member of group.members) {
      if (!member || member.source !== source) continue;
      const pts = [];
      for (const row of rows || []) {
        if (!row || row.indicator !== member.indicator) continue;
        const value = typeof row.value === "number" && Number.isFinite(row.value) ? row.value : null;
        if (value === null) continue;
        if (!monthOf(row.period)) continue;
        pts.push({ period: String(row.period), value });
      }
      const periodTransform = member.period_transform || "as_is";
      const minObs = Number.isFinite(member.min_observations) ? member.min_observations : 1;
      let transformed = [];
      if (periodTransform === "monthly_average") {
        const buckets = new Map();
        for (const pt of pts) {
          const ym = monthOf(pt.period);
          if (!buckets.has(ym)) buckets.set(ym, { sum: 0, count: 0 });
          const b = buckets.get(ym);
          b.sum += pt.value; b.count += 1;
        }
        for (const [ym, b] of buckets) {
          if (b.count < minObs) continue;
          transformed.push({ period: ym, value: b.sum / b.count });
        }
      } else if (periodTransform === "month_end") {
        const buckets = new Map();
        for (const pt of pts) {
          const ym = monthOf(pt.period);
          const b = buckets.get(ym);
          if (!b || pt.period > b.period) buckets.set(ym, pt);
        }
        const maxYm = [...buckets.keys()].sort().pop();
        for (const [ym, b] of buckets) {
          if (ym === maxYm) continue; // 最新一个月可能尚未结束
          const count = pts.filter((pt) => monthOf(pt.period) === ym).length;
          if (count < minObs) continue;
          transformed.push({ period: ym, value: b.value });
        }
      } else {
        transformed = pts.map((pt) => ({ period: pt.period, value: pt.value }));
      }
      for (const t of transformed) {
        let value = t.value;
        if (member.value_transform === "reciprocal") value = value === 0 ? NaN : 1 / value;
        if (!Number.isFinite(value)) continue;
        out.push({ indicator: group.id, period: t.period, value, unit: group.unit });
      }
    }
  }
  return out;
}

function compareValues(a, b, tolerance) {
  if (isNullish(a) && isNullish(b)) return { equal: true };
  if (isNullish(a) || isNullish(b)) return { equal: false, reason: "null_mismatch" };
  if (typeof a === "number" && typeof b === "number") {
    if (Number.isFinite(a) && Number.isFinite(b)) {
      const diff = Math.abs(a - b);
      const allowed = Math.max(tolerance.abs_tol, tolerance.rel_tol * Math.max(Math.abs(a), Math.abs(b)));
      return diff <= allowed ? { equal: true, diff } : { equal: false, reason: "number_mismatch", diff };
    }
    return Object.is(a, b) ? { equal: true } : { equal: false, reason: "number_mismatch" };
  }
  if (typeof a === "string" && typeof b === "string") {
    return a.trim() === b.trim() ? { equal: true } : { equal: false, reason: "string_mismatch" };
  }
  if (typeof a === "boolean" && typeof b === "boolean") {
    return a === b ? { equal: true } : { equal: false, reason: "boolean_mismatch" };
  }
  if (typeof a === "object" && typeof b === "object") {
    return JSON.stringify(a) === JSON.stringify(b) ? { equal: true } : { equal: false, reason: "object_mismatch" };
  }
  return { equal: false, reason: "type_mismatch" };
}

function compareRows(capability, params, okResults, tolerance, fieldTolerances, fieldFilter, toleranceFor, keyFn, fieldNormalizers) {
  const maps = okResults.map((r) => {
    const map = new Map();
    for (const row of r.rows) {
      const key = typeof keyFn === "function" ? keyFn(row) : keyFor(capability, params, row);
      if (key === undefined || key === null) continue;
      if (!map.has(key)) map.set(key, row);
    }
    return { source: r.source, map };
  });
  const allKeys = new Set();
  for (const m of maps) for (const key of m.map.keys()) allKeys.add(key);
  const onlyInSource = {};
  for (const m of maps) onlyInSource[m.source] = 0;
  const discrepancies = [];
  let discrepancyCount = 0;
  let truncated = false;
  let overlapKeys = 0;
  let matchedKeys = 0;
  let comparedFields = 0;
  let agreedFields = 0;
  let fieldsOnlyOneSource = 0;
  const comparedNames = new Set();
  const allowField = Array.isArray(fieldFilter) && fieldFilter.length > 0 ? new Set(fieldFilter) : null;
  for (const key of allKeys) {
    const holders = [];
    for (const m of maps) if (m.map.has(key)) holders.push({ source: m.source, row: m.map.get(key) || {} });
    if (holders.length < 2) {
      if (holders.length === 1) onlyInSource[holders[0].source] += 1;
      continue;
    }
    overlapKeys += 1;
    const fields = new Set();
    for (const h of holders) for (const f of Object.keys(h.row)) fields.add(f);
    const fieldNames = [...fields].sort().filter((f) => !allowField || allowField.has(f));
    let keyHasDiscrepancy = false;
    for (const field of fieldNames) {
      const rules = fieldNormalizers && Object.prototype.hasOwnProperty.call(fieldNormalizers, field) ? fieldNormalizers[field] : null;
      const vals = [];
      for (const h of holders) {
        if (Object.prototype.hasOwnProperty.call(h.row, field)) {
          const raw = h.row[field];
          vals.push({ source: h.source, value: rules ? applyFieldNormalizers(rules, raw, h.row) : raw, raw });
        }
      }
      if (vals.length < 2) {
        fieldsOnlyOneSource += 1;
        continue;
      }
      comparedFields += 1;
      comparedNames.add(field);
      let fieldOk = true;
      let reason = null;
      const fieldTolerance = (fieldTolerances && fieldTolerances[field])
          ? { ...tolerance, ...fieldTolerances[field] } : tolerance;
      let effectiveTolerance = fieldTolerance;
      if (typeof toleranceFor === "function") {
        const override = toleranceFor(key, field);
        if (override) effectiveTolerance = { ...fieldTolerance, ...override };
      }
      for (let i = 1; i < vals.length; i++) {
        const cmp = compareValues(vals[0].value, vals[i].value, effectiveTolerance);
        if (!cmp.equal) {
          fieldOk = false;
          reason = cmp.reason || "value_mismatch";
          break;
        }
      }
      if (fieldOk) {
        agreedFields += 1;
        continue;
      }
      keyHasDiscrepancy = true;
      discrepancyCount += 1;
      if (discrepancies.length < tolerance.max_discrepancies) {
        const values = {};
        for (const v of vals) values[v.source] = v.raw !== undefined ? v.raw : v.value;
        const entry = { key, field, values, reason };
        if (rules) {
          const normalized = {};
          for (const v of vals) normalized[v.source] = v.value;
          entry.normalized_values = normalized;
        }
        discrepancies.push(entry);
      } else {
        truncated = true;
      }
    }
    if (!keyHasDiscrepancy) matchedKeys += 1;
  }
  return {
    overlap_keys: overlapKeys,
    matched_keys: matchedKeys,
    compared_fields: comparedFields,
    agreed_fields: agreedFields,
    fields_only_one_source: fieldsOnlyOneSource,
    only_in_source: onlyInSource,
    discrepancies,
    discrepancies_count: discrepancyCount,
    discrepancies_truncated: truncated,
    compared_field_names: [...comparedNames].sort(),
  };
}

class SourceRouter {
  constructor(opts) {
    if (!opts || !Array.isArray(opts.providers) || opts.providers.length === 0) {
      throw new Error("SourceRouter requires providers[]");
    }
    this.services = opts.providers.map((provider) => new ProviderService({
      provider, now: opts.now, ttlMs: opts.ttlMs, cacheDir: opts.cacheDir,
    }));
    this.policy = opts.policy || {};
    this.now = opts.now || (() => Date.now());
    // 健康度配置：opts.health 优先，其次策略文件 health 段，最后默认值。
    const policyHealth = (this.policy && this.policy.health) || {};
    this.health = { ...DEFAULT_HEALTH, ...policyHealth, ...(opts.health || {}) };
    // 空结果切换：主源返回 0 行时继续尝试下一个候选（静默故障/降级常见于返回空列表）。
    // 默认开启；若全部候选均为空，返回第一个源的空结果（保持原语义，不报错、不降权）。
    // 空结果不记入健康度失败——"市场真没数据"与"接口故障"分开判断。
    this.emptyFallback = opts.emptyFallback !== false;
    // 失败记忆只存在进程内：不落盘，避免把一次网络抖动永久记成「坏源」。
    this._healthState = new Map();
    // 窗口型能力的本地累积缓存（旁路，可选）。opts.accumulation 支持两种形态：
    //   1) 直接的 AccumulationStore 实例（测试/受控注入）；
    //   2) { dir, capabilities?, nowIso? } 配置，由本类构造实例。
    // 未配置时 accumulation=null，取数与累积行为完全退化为原样。
    this.accumulation = null;
    if (opts.accumulation) {
      if (typeof opts.accumulation.merge === "function") this.accumulation = opts.accumulation;
      else if (opts.accumulation.dir) {
        this.accumulation = new AccumulationStore({
          dir: opts.accumulation.dir,
          now: opts.now,
          nowIso: opts.accumulation.nowIso,
          capabilities: opts.accumulation.capabilities,
          pruning: opts.accumulation.pruning,
        });
      }
    }
  }

  names() {
    return this.services.map((s) => s.provider.name);
  }

  /** 读取某源的健康状态（只读快照，供观测/测试）。 */
  healthOf(name) {
    const st = this._healthState.get(name);
    if (!st) return { failures: 0, demoted: false, cooldown_until: null };
    const now = this.now();
    return {
      failures: st.failures,
      demoted: st.demotedUntil > now,
      cooldown_until: st.demotedUntil > now ? new Date(st.demotedUntil).toISOString() : null,
      last_error_code: st.lastErrorCode || null,
      last_failure_at: st.lastFailureAt ? new Date(st.lastFailureAt).toISOString() : null,
    };
  }

  /** 全部源的健康快照（按候选顺序无关的字典）。 */
  healthSnapshot() {
    const out = {};
    for (const name of this.names()) out[name] = this.healthOf(name);
    return out;
  }

  _recordSuccess(name) {
    // 成功即清零：一次成功说明该源已恢复，不该继续背着历史失败。
    this._healthState.delete(name);
  }

  _recordFailure(name, errorCode) {
    if (!this.health.enabled) return;
    if (HEALTH_NEUTRAL_ERRORS.has(errorCode)) return;
    const now = this.now();
    const st = this._healthState.get(name) || { failures: 0, demotedUntil: 0, demotions: 0 };
    st.failures += 1;
    st.lastErrorCode = errorCode;
    st.lastFailureAt = now;
    if (st.failures >= this.health.failure_threshold) {
      // 指数退避：每多降权一次，冷却时间翻倍，封顶 max_cooldown_ms。
      const factor = Math.pow(2, Math.max(0, st.demotions));
      const cooldown = Math.min(this.health.cooldown_ms * factor, this.health.max_cooldown_ms);
      st.demotedUntil = now + cooldown;
      st.demotions += 1;
    }
    this._healthState.set(name, st);
  }

  /**
   * 按健康度重排候选顺序：健康的源保持原相对顺序在前，被降权的源排到末尾。
   * 只降权、绝不剔除——被降权的源仍会被尝试（如果前面的源都失败）。
   * 显式传入 sources 时不重排：调用方明确指定顺序时尊重其意图。
   */
  _applyHealth(order, explicit) {
    if (!this.health.enabled || explicit) return order.slice();
    const now = this.now();
    const healthy = [];
    const demoted = [];
    for (const name of order) {
      const st = this._healthState.get(name);
      if (st && st.demotedUntil > now) demoted.push(name);
      else healthy.push(name);
    }
    return healthy.concat(demoted);
  }

  _service(name) {
    return this.services.find((s) => s.provider.name === name) || null;
  }

  _declares(svc, capability) {
    const caps = typeof svc.provider.capabilities === "function" ? svc.provider.capabilities() : [];
    return Array.isArray(caps) && caps.includes(capability);
  }

  _order(capability, explicit, section) {
    if (Array.isArray(explicit) && explicit.length > 0) {
      return explicit.map((x) => String(x).trim()).filter(Boolean);
    }
    const map = (this.policy && this.policy[section]) || {};
    const list = map[capability];
    return Array.isArray(list) ? list.slice() : [];
  }

  /**
   * 自动切换取数：按顺序尝试候选源，第一个成功即返回；记录全部尝试。
   * INVALID_PARAM 视为请求本身错误，不在其他源上重复尝试。
   *
   * 候选顺序会按健康度重排（显式传 sources 时不重排）：连续失败达阈值的源被排到末尾，
   * 但不会被剔除——前面的源都失败时它仍会被尝试。attempts 里记录 demoted / demoted_reason 便于观测。
   */
  async fetchWithFailover(capability, params, options) {
    const opts = options || {};
    const p = params || {};
    const configuredOrder = this._order(capability, opts.sources, "order");
    const explicitSources = Array.isArray(opts.sources) && opts.sources.length > 0;
    const order = this._applyHealth(configuredOrder, explicitSources && !opts.applyHealth);
    const attempts = [];
    if (order.length === 0) {
      return {
        ok: false, capability, params: p, source: null, data: null,
        error: {
          code: "NO_ROUTING_POLICY",
          message: `未为 ${capability} 配置候选源顺序（请在 config/source_policy.json 的 order 中配置，或显式传 sources）`,
        },
        meta: { fallback_used: false, attempts },
      };
    }
    // 容灾取数语义是「第一个成功源即采用」，因此默认用跨源共享缓存域：
    // 主源失败切到备用源时可直接命中同参数结果，不必重新回源。
    // 调用方显式传 cacheScope 可覆盖；crossCheck 路径不受影响（它强制 provider 隔离）。
    const fetchOpts = opts.cacheScope ? opts : { ...opts, cacheScope: "shared" };
    const orderChanged = order.join(",") !== configuredOrder.join(",");
    // 空结果兜底：记住第一个成功但 0 行的结果，若后续候选也全空则返回它（保持原语义）。
    let firstEmpty = null;
    for (const name of order) {
      const svc = this._service(name);
      if (!svc) {
        attempts.push({ source: name, stage: "not_loaded", ok: false, error_code: "SOURCE_NOT_AVAILABLE", error_message: "provider 未启用或未加载" });
        continue;
      }
      if (!this._declares(svc, capability)) {
        attempts.push({ source: name, stage: "skipped", ok: false, error_code: "CAPABILITY_NOT_SUPPORTED", error_message: `provider ${name} 未声明能力 ${capability}` });
        continue;
      }
      const started = this.now();
      const res = await svc.get(capability, p, fetchOpts);
      const attempt = {
        source: name, stage: "fetched", ok: Boolean(res.ok),
        duration_ms: Math.max(0, this.now() - started),
        cached: Boolean(res.meta && res.meta.cached),
        authorization: svc.provider.authorization,
      };
      // 记录降权信息：便于观测「为什么这个源排在后面」。
      const health = this.healthOf(name);
      if (health.demoted) {
        attempt.demoted = true;
        attempt.demoted_reason = `连续失败 ${health.failures} 次（最近错误 ${health.last_error_code}），冷却至 ${health.cooldown_until}`;
      }
      if (res.ok) {
        const rows = Array.isArray(res.data && res.data.rows) ? res.data.rows : null;
        attempt.rows = rows ? rows.length : null;
        attempts.push(attempt);
        this._recordSuccess(name);
        // 空结果不算故障：不降权、不中断；若开启空结果切换且有后续候选，继续尝试。
        if (this.emptyFallback && rows && rows.length === 0) {
          attempt.empty_result = true;
          if (!firstEmpty) {
            firstEmpty = {
              ok: true, capability, params: p, source: name, data: res.data, error: null,
              meta: {
                ...(res.meta || {}),
                fallback_used: false,
                health_reordered: orderChanged,
                empty_result: true,
                attempts,
              },
            };
          }
          continue;
        }
        // 旁路累积：仅对白名单窗口型能力，且仅在配置了 accumulation 时写入。
        // 该写入不影响返回信封（data/meta 与从前完全一致），失败也不改变取数结果。
        let accumulation = null;
        if (this.accumulation && isAccumulable(capability)) {
          try {
            accumulation = this.accumulation.merge(capability, p, res.data, {
              source: name,
              authorization: svc.provider.authorization,
            });
          } catch (err) {
            accumulation = { ok: false, reason: "MERGE_FAILED", message: String(err && err.message ? err.message : err) };
          }
        }
        return {
          ok: true, capability, params: p, source: name, data: res.data, error: null,
          meta: {
            ...(res.meta || {}),
            fallback_used: attempts.length > 1,
            health_reordered: orderChanged,
            ...(attempts.some((a) => a.empty_result)
              ? { empty_fallback_used: true, empty_sources: attempts.filter((a) => a.empty_result).map((a) => a.source) }
              : {}),
            ...(accumulation ? { accumulation } : {}),
            attempts,
          },
        };
      }
      attempt.error_code = (res.error && res.error.code) || "PROVIDER_ERROR";
      attempt.error_message = (res.error && res.error.message) || "provider 取数失败";
      attempts.push(attempt);
      this._recordFailure(name, attempt.error_code);
      if (NON_RETRYABLE.has(attempt.error_code)) break;
    }
    // 共享缓存兜底：全部候选源都失败后，才尝试同 authorization 内任一源此前成功写入的结果。
    // 放在最后是为了不颠倒容灾优先级——健康的主源永远先用自己的数据。
    // 请求本身错误（INVALID_PARAM 等）不做兜底：那不是「取不到数」，而是请求写错了。
    const nonRetryable = attempts.some((a) => NON_RETRYABLE.has(a.error_code));
    if (!nonRetryable && fetchOpts.cacheScope === "shared") {
      for (const name of order) {
        const svc = this._service(name);
        if (!svc || !this._declares(svc, capability)) continue;
        const rescued = svc.readShared(capability, p);
        if (!rescued) continue;
        const origin = (rescued.meta && rescued.meta.cache_origin_provider) || name;
        attempts.push({
          source: name, stage: "cache_rescue", ok: true,
          cached: true, cache_origin_provider: origin,
          authorization: svc.provider.authorization,
          rows: Array.isArray(rescued.data && rescued.data.rows) ? rescued.data.rows.length : null,
        });
        return {
          ok: true, capability, params: p, source: origin, data: rescued.data, error: null,
          meta: {
            ...(rescued.meta || {}),
            fallback_used: true, cache_rescue: true, degraded: true,
            upstream_error: "所有候选源均取数失败，返回共享缓存中最近一次成功结果",
            attempts,
          },
        };
      }
    }
    // 全部候选均为空结果：返回第一个源的空结果（保持原语义——"市场真没数据"不是错误）。
    // 放在共享缓存兜底之后：若缓存里有此前成功写入的非空数据，优先返回缓存更有价值。
    if (firstEmpty) {
      firstEmpty.meta.attempts = attempts;
      firstEmpty.meta.fallback_used = attempts.length > 1;
      return firstEmpty;
    }
    return {
      ok: false, capability, params: p, source: null, data: null,
      error: {
        code: "ALL_SOURCES_FAILED",
        message: `所有候选源均未返回数据：${attempts.map((a) => `${a.source}:${a.error_code}`).join("；") || "无候选"}`,
        attempts,
      },
      meta: { fallback_used: attempts.length > 1, attempts },
    };
  }

  /**
   * 显式取「累积历史」：先走正常容灾取数（成功即旁路 merge 进累积缓存），
   * 再把本地累积的全部历史作为 data.rows 返回，使超出上游窗口的日期仍可回溯。
   *
   * 这是 opt-in 方法：普通 fetch/fetchWithFailover 的返回语义完全不变。
   * 未配置累积、能力不在白名单、或取数失败时，退化为普通取数结果并标注原因。
   * data 保留本次取数的 fields/units 骨架，仅 rows/count 替换为按主键去重后的累积历史。
   */
  async fetchAccumulated(capability, params, options) {
    const opts = options || {};
    const p = params || {};
    const fresh = await this.fetchWithFailover(capability, p, opts);
    if (!fresh.ok || !this.accumulation || !isAccumulable(capability)) {
      return {
        ...fresh,
        meta: {
          ...(fresh.meta || {}),
          accumulated: false,
          accumulation_reason: !fresh.ok ? "FETCH_FAILED" : (!this.accumulation ? "NO_STORE" : "NOT_ACCUMULABLE"),
        },
      };
    }
    const authorization = fresh.meta && fresh.meta.authorization ? fresh.meta.authorization : null;
    const history = this.accumulation.historyEnvelope(capability, { authorization });
    const base = fresh.data && typeof fresh.data === "object" && !Array.isArray(fresh.data) ? fresh.data : {};
    const data = { ...base, rows: history.rows, count: history.rows.length };
    return {
      ...fresh,
      data,
      meta: {
        ...(fresh.meta || {}),
        accumulated: true,
        accumulation: {
          upstream_rows: Array.isArray(base.rows) ? base.rows.length : 0,
          accumulated_rows: history.rows.length,
          accumulated_at: history.accumulated_at,
          // 透传本次旁路 merge 的裁剪统计（fetchWithFailover 已写入 fresh.meta.accumulation）
          ...(fresh.meta && fresh.meta.accumulation && typeof fresh.meta.accumulation.pruned === "number"
            ? { pruned: fresh.meta.accumulation.pruned } : {}),
          ...(fresh.meta && fresh.meta.accumulation && typeof fresh.meta.accumulation.expired === "number"
            ? { expired: fresh.meta.accumulation.expired } : {}),
          ...(fresh.meta && fresh.meta.accumulation && typeof fresh.meta.accumulation.expired_by_data === "number"
            ? { expired_by_data: fresh.meta.accumulation.expired_by_data } : {}),
          ...(history.date_injected
            ? { date_injected: true, note: "data.rows 为本地累积历史（按参数 date|主键去重，并为主键仅 code 的行注入 date 字段），含超出上游窗口的日期" }
            : { note: "data.rows 为本地累积历史（按 catalog 主键去重，含超出上游窗口的日期），非本次上游原样返回" }),
        },
      },
    };
  }

  /**
   * 交叉校验（只读）：向 ≥2 个源取同一 capability/params，按主键对齐并逐字段比较。
   * consistent=true 表示所有可比字段在容差内一致；null 表示没有可对齐的主键（无法校验）。
   */
  async crossCheck(capability, params, options) {
    const opts = options || {};
    const p = params || {};
    const defaults = (this.policy && this.policy.defaults) || {};
    const tol = opts.tolerance || {};
    const tolerance = {
      abs_tol: numberOr(tol.abs_tol, numberOr(defaults.abs_tol, DEFAULT_TOLERANCE.abs_tol)),
      rel_tol: numberOr(tol.rel_tol, numberOr(defaults.rel_tol, DEFAULT_TOLERANCE.rel_tol)),
      max_discrepancies: numberOr(tol.max_discrepancies, numberOr(defaults.max_discrepancies, DEFAULT_TOLERANCE.max_discrepancies)),
    };
    const fieldTolerances = opts.fieldTolerances || (this.policy && this.policy.field_tolerances) || {};
    if (tolerance.abs_tol < 0 || tolerance.rel_tol < 0 || tolerance.max_discrepancies < 0) {
      return { ok: false, capability, params: p, consistent: null, error: { code: "INVALID_TOLERANCE", message: "容差必须为非负数" }, sources: [] };
    }
    let order = this._order(capability, opts.sources, "crosscheck");
    if (order.length === 0) {
      // 未配置交叉校验策略时，默认对全部已启用的非合成 provider 做比较（只读，无副作用）。
      order = this.services
        .filter((s) => s.provider.authorization !== "synthetic" && this._declares(s, capability))
        .map((s) => s.provider.name);
    }
    const sourceResults = [];
    const okResults = [];
    for (const name of order) {
      const svc = this._service(name);
      if (!svc) {
        sourceResults.push({ source: name, ok: false, rows: 0, error_code: "SOURCE_NOT_AVAILABLE", error_message: "provider 未启用或未加载" });
        continue;
      }
      if (!this._declares(svc, capability)) {
        sourceResults.push({ source: name, ok: false, rows: 0, error_code: "CAPABILITY_NOT_SUPPORTED", error_message: `provider ${name} 未声明能力 ${capability}` });
        continue;
      }
      // 交叉校验必须按源隔离取数：若允许跨源共享缓存，多个源会命中同一份结果，
      // 一致性校验退化为自我比较，discrepancies 永远为 0 —— 那是假的一致。
      const res = await svc.get(capability, p, { ...opts, cacheScope: "provider" });
      if (!res.ok) {
        sourceResults.push({
          source: name, ok: false, rows: 0,
          error_code: (res.error && res.error.code) || "PROVIDER_ERROR",
          error_message: (res.error && res.error.message) || "provider 取数失败",
        });
        continue;
      }
      const rows = Array.isArray(res.data && res.data.rows) ? res.data.rows : [];
      const entry = { source: name, ok: true, rows: rows.length, cached: Boolean(res.meta && res.meta.cached) };
      sourceResults.push(entry);
      okResults.push({ source: name, rows });
    }
    const base = { capability, params: p, sources: sourceResults, tolerance: { abs_tol: tolerance.abs_tol, rel_tol: tolerance.rel_tol } };
    if (okResults.length < 2) {
      return {
        ok: false, ...base, consistent: null,
        error: {
          code: "INSUFFICIENT_SOURCES",
          message: `交叉校验至少需要 2 个成功源，当前成功 ${okResults.length} 个（候选：${order.join(", ") || "无"}）`,
        },
      };
    }
    // 指标等价投影：不同来源的原生 indicator 命名空间不同时，用 policy.equivalents 投影为规范指标后再比较
    const equivalenceGroups = this.policy && this.policy.equivalents && Array.isArray(this.policy.equivalents[capability])
      && this.policy.equivalents[capability].length > 0 ? this.policy.equivalents[capability] : null;
    let compareInputs = okResults;
    let toleranceFor = null;
    if (equivalenceGroups) {
      compareInputs = okResults.map((r) => ({ source: r.source, rows: projectEquivalentRows(r.source, r.rows, equivalenceGroups) }));
      const toleranceByKey = new Map();
      for (const g of equivalenceGroups) {
        const t = {};
        if (typeof g.rel_tol === "number") t.rel_tol = g.rel_tol;
        if (typeof g.abs_tol === "number") t.abs_tol = g.abs_tol;
        if (Object.keys(t).length > 0) toleranceByKey.set(g.id, t);
      }
      if (toleranceByKey.size > 0) {
        toleranceFor = (key, field) => {
          if (field !== "value") return null;
          const id = String(key).split("|")[0];
          return toleranceByKey.get(id) || null;
        };
      }
    }
    const policyFields = this.policy && this.policy.fields && this.policy.fields[capability];
    const fieldFilter = Array.isArray(opts.fields) ? opts.fields : (Array.isArray(policyFields) ? policyFields : null);
    // key_fields 覆盖：按策略指定字段子集构造对齐键（例如跨源快照日期不同时按 index_code+code 对齐成员）
    const keyFields = this.policy && this.policy.key_fields && Array.isArray(this.policy.key_fields[capability]) && this.policy.key_fields[capability].length > 0
      ? this.policy.key_fields[capability] : null;
    const policyNormalize = this.policy && this.policy.normalize && this.policy.normalize[capability];
    const fieldNormalizers = policyNormalize && typeof policyNormalize === "object" && !Array.isArray(policyNormalize) ? policyNormalize : null;
    // 归一规则同时作用于对齐键：若键字段（如 announcement 的 title）需要归一才能跨源对齐，先用归一后的行构造 key，原始行仍用于比较/展示。
    const rowForKey = (row) => {
      if (!fieldNormalizers || !row || typeof row !== "object") return row;
      const out = { ...row };
      for (const [field, rules] of Object.entries(fieldNormalizers)) {
        if (Object.prototype.hasOwnProperty.call(row, field)) out[field] = applyFieldNormalizers(rules, row[field], row);
      }
      return out;
    };
    const keyFn = keyFields
      ? (row) => { const r = rowForKey(row); return keyFields.map((f) => (r && r[f] !== undefined && r[f] !== null ? String(r[f]) : "")).join("|"); }
      : (fieldNormalizers ? (row) => keyFor(capability, p, rowForKey(row)) : null);
    const cmp = compareRows(capability, p, compareInputs, tolerance, fieldTolerances, fieldFilter, toleranceFor, keyFn, fieldNormalizers);
    const consistent = cmp.overlap_keys === 0 ? null : cmp.discrepancies_count === 0;
    return {
      ok: true,
      ...base,
      ...cmp,
      tolerance: {
        abs_tol: tolerance.abs_tol, rel_tol: tolerance.rel_tol, max_discrepancies: tolerance.max_discrepancies,
        field_tolerances: fieldTolerances,
      },
      consistent,
      warning: cmp.overlap_keys === 0 ? "NO_OVERLAPPING_KEYS" : null,
      fields_filter: fieldFilter && fieldFilter.length > 0 ? fieldFilter.slice() : null,
      ...(equivalenceGroups ? { equivalents_applied: equivalenceGroups.map((g) => g.id) } : {}),
      ...(keyFields ? { key_fields: keyFields.slice() } : {}),
      ...(fieldNormalizers ? { normalized_fields: Object.keys(fieldNormalizers).sort() } : {}),
      generated_at: new Date(this.now()).toISOString(),
    };
  }
}

module.exports = { SourceRouter, loadSourcePolicy, compareValues, projectEquivalentRows, applyFieldNormalizers, toHalfwidth, DEFAULT_TOLERANCE, SUPPORTED_FIELD_NORMALIZERS };
