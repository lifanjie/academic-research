#!/usr/bin/env node
"use strict";

/**
 * 生产环境发布后冒烟（在目标 ECS 上以项目目录运行：node deploy/prod_smoke.js）。
 *
 * - 临时创建一把一次性 API Key（明文只在内存中，不打印/不写文件），完成只读请求后立即撤销；
 * - 不访问上游、不写归档、不写日志；只验证本机回环数据 API：
 *   1) /api/v1/health 公开可访问
 *   2) 无 Key 访问归档/指标返回 401
 *   3) 归档查询 200、带 DuckDB 读模型标识（meta.read_model.engine=duckdb）
 *   4) 同一请求带 If-None-Match 返回 304
 *   5) 导出 JSONL：流式（无 Content-Length），行数 = X-Export-Rows
 *   6) /api/v1/metrics 默认多 worker 聚合视图（aggregate.workers 与配置 worker 数一致、collection.complete）
 *   7) /api/v1/metrics?local=1 不含 aggregate
 *   （实时端点依赖外部开放许可上游/Python 桥，不在离线冒烟范围）
 *
 * 输出一行 JSON 摘要（不含 Key），exit 0/1。
 */

const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const { ApiKeyStore } = require(path.join(ROOT, "src", "api_keys.js"));

const BASE = process.env.ACADEMIC_SMOKE_BASE || "http://127.0.0.1:8787";
const KEYS_FILE = process.env.ACADEMIC_API_KEYS_FILE || path.join(ROOT, "logs", "api_keys.json");
const EXPECTED_WORKERS = Number(process.env.ACADEMIC_SMOKE_WORKERS || 4);

async function run() {
  const store = new ApiKeyStore(KEYS_FILE);
  const created = store.create(`release-smoke-${new Date().toISOString().slice(0, 16)}`);
  const key = created.key;
  const auth = { "X-API-Key": key };
  const checks = {};
  try {
    const health = await fetch(`${BASE}/api/v1/health`);
    const healthJson = await health.json();
    checks.health = { status: health.status, ok: healthJson.ok === true, capabilities: healthJson.capabilities };

    const unauth = await fetch(`${BASE}/api/v1/archive/quote?latest=true&limit=1`);
    checks.unauth_archive_status = unauth.status;
    const unauthMetrics = await fetch(`${BASE}/api/v1/metrics`);
    checks.unauth_metrics_status = unauthMetrics.status;

    const archiveRes = await fetch(`${BASE}/api/v1/archive/quote?latest=true&limit=5`, { headers: auth });
    const archiveJson = await archiveRes.json();
    const etag = archiveRes.headers.get("etag");
    checks.archive = {
      status: archiveRes.status, ok: archiveJson.ok === true, total: archiveJson.total,
      returned: archiveJson.returned, engine: archiveJson.meta && archiveJson.meta.read_model ? archiveJson.meta.read_model.engine : null,
      etag, cache_control: archiveRes.headers.get("cache-control"),
    };

    const etagRes = await fetch(`${BASE}/api/v1/archive/quote?latest=true&limit=5`, { headers: { ...auth, "If-None-Match": etag || "" } });
    checks.etag_304 = { status: etagRes.status, body_bytes: (await etagRes.arrayBuffer()).byteLength };

    const exportRes = await fetch(`${BASE}/api/v1/archive/export?capability=quote&latest=true&format=jsonl`, { headers: auth });
    const exportText = await exportRes.text();
    const lines = exportText.split("\n").filter(Boolean);
    checks.export = {
      status: exportRes.status,
      rows_header: exportRes.headers.get("x-export-rows"),
      truncated_header: exportRes.headers.get("x-export-truncated"),
      content_length: exportRes.headers.get("content-length"),
      transfer_encoding: exportRes.headers.get("transfer-encoding"),
      body_lines: lines.length,
    };

    const metricsRes = await fetch(`${BASE}/api/v1/metrics`, { headers: auth });
    const metricsJson = await metricsRes.json();
    checks.metrics_aggregate = {
      status: metricsRes.status,
      workers_configured: metricsJson.process ? metricsJson.process.workers_configured : null,
      aggregate_present: Boolean(metricsJson.aggregate),
      aggregate_workers: metricsJson.aggregate ? metricsJson.aggregate.workers : null,
      workers_len: Array.isArray(metricsJson.workers) ? metricsJson.workers.length : null,
      collection: metricsJson.collection || null,
      aggregate_requests_total: metricsJson.aggregate ? metricsJson.aggregate.http.requests_total : null,
    };
    const localRes = await fetch(`${BASE}/api/v1/metrics?local=1`, { headers: auth });
    const localJson = await localRes.json();
    checks.metrics_local = { status: localRes.status, aggregate_absent: localJson.aggregate === undefined, pid: localJson.process ? localJson.process.pid : null };

    const failures = [];
    if (!(checks.health.status === 200 && checks.health.ok)) failures.push("health");
    if (checks.unauth_archive_status !== 401) failures.push("unauth_archive_not_401");
    if (checks.unauth_metrics_status !== 401) failures.push("unauth_metrics_not_401");
    if (!(checks.archive.status === 200 && checks.archive.ok && checks.archive.returned > 0)) failures.push("archive_query");
    if (checks.archive.engine !== "duckdb") failures.push("read_model_not_duckdb");
    if (!/^W\//.test(checks.archive.etag || "")) failures.push("etag_missing");
    if (checks.archive.cache_control !== "no-cache") failures.push("cache_control");
    if (checks.etag_304.status !== 304 || checks.etag_304.body_bytes !== 0) failures.push("etag_304");
    if (checks.export.status !== 200 || Number(checks.export.rows_header) !== checks.export.body_lines || checks.export.content_length !== null) failures.push("export_stream");
    if (!checks.metrics_aggregate.aggregate_present || checks.metrics_aggregate.aggregate_workers !== EXPECTED_WORKERS
      || !checks.metrics_aggregate.collection || checks.metrics_aggregate.collection.complete !== true) failures.push("metrics_aggregate");
    if (!checks.metrics_local.aggregate_absent) failures.push("metrics_local");
    return { ok: failures.length === 0, base: BASE, expected_workers: EXPECTED_WORKERS, checks, failures };
  } finally {
    try { store.revoke(created.item.id); } catch (err) { /* ignore */ }
  }
}

run().then((out) => {
  console.log(JSON.stringify(out));
  process.exitCode = out.ok ? 0 : 1;
}).catch((err) => {
  console.log(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }));
  process.exitCode = 1;
});
