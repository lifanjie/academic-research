"use strict";

const { queryArchiveAsync, DataAccessError } = require("./data_access");
const MAX_ITEMS = 20;
const MAX_BYTES = 4 * 1024 * 1024;
const profileFields = {
  type: "array", minItems: 1, maxItems: 3, uniqueItems: true,
  items: { type: "string", enum: ["code", "founded_date", "listed_date"] },
  description: "仅 companyProfile，按需读取持久化固定字段",
};
const batchSchema = {
  type: "object", required: ["queries"], additionalProperties: false,
  properties: {
    queries: {
      type: "array", minItems: 1, maxItems: MAX_ITEMS,
      items: {
        type: "object", required: ["mode", "capability"], additionalProperties: false,
        properties: {
          mode: { type: "string", enum: ["archive", "realtime"] },
          capability: { type: "string", minLength: 1 },
          params: { type: "object", additionalProperties: { type: ["string", "number", "boolean"] },
            description: "归档筛选和分页参数，或实时能力参数" },
          fields: profileFields,
        },
      },
    },
  },
};

const archiveKeys = new Set(["source", "data_status", "authorization", "q", "latest", "order", "limit", "offset"]);
const object = v => v && typeof v === "object" && !Array.isArray(v);
const failure = (code, message) => ({ ok: false, error: { code, message } });

async function queryBatch(dataDir, realtime, input) {
  if (!object(input) || Object.keys(input).length !== 1 || !Array.isArray(input.queries) ||
      !input.queries.length || input.queries.length > MAX_ITEMS) {
    throw new DataAccessError("INVALID_PARAM", "queries 必须为 1 至 20 项的数组");
  }
  const jobs = new Map();
  const results = new Array(input.queries.length);
  input.queries.forEach((item, index) => {
    const { mode, capability, params = {}, fields } = item || {};
    if (!object(item) || Object.keys(item).some(k => !["mode", "capability", "params", "fields"].includes(k)) ||
        !["archive", "realtime"].includes(mode) || typeof capability !== "string" || !capability.trim() ||
        !object(params) || Object.values(params).some(v => !["string", "number", "boolean"].includes(typeof v) ||
          (typeof v === "number" && !Number.isFinite(v))) ||
        (mode === "archive" && (fields !== undefined || Object.keys(params).some(k => !archiveKeys.has(k)))) ||
        (fields !== undefined && (!Array.isArray(fields) || fields.some(f => typeof f !== "string")))) {
      results[index] = failure("INVALID_PARAM", "批量查询项或参数无效");
      return;
    }
    const key = JSON.stringify([mode, capability, Object.keys(params).sort().map(k => [k, params[k]]), fields]);
    if (!jobs.has(key)) jobs.set(key, { mode, capability, params, fields, indices: [] });
    jobs.get(key).indices.push(index);
  });

  const pending = jobs.values();
  let remaining = MAX_BYTES;
  async function worker() {
    for (const { mode, capability, params, fields, indices } of pending) {
      let result;
      try {
        result = mode === "archive" ? await queryArchiveAsync(dataDir, { ...params, capability })
          : await realtime.fetch(capability, params, fields);
      } catch (err) {
        result = err instanceof DataAccessError ? failure(err.code, err.message)
          : failure("INTERNAL_ERROR", "查询失败");
      }
      const bytes = Buffer.byteLength(JSON.stringify(result));
      for (const i of indices) {
        if (bytes > remaining) results[i] = failure("RESULT_TOO_LARGE", "请缩小查询范围或拆分批次");
        else {
          results[i] = result;
          remaining -= bytes;
        }
      }
      // 冷归档查询是同步操作，交还事件循环后再处理下一项。
      await new Promise(resolve => setImmediate(resolve));
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, jobs.size) }, worker));
  const failed = results.filter(r => !r.ok).length;
  return { ok: true, total: results.length, failed, results };
}

module.exports = { queryBatch, batchSchema, profileFields };
