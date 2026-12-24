#!/usr/bin/env node
"use strict";

/**
 * 生产 8766 管理后台发布后冒烟（在目标 ECS 项目目录运行：node deploy/prod_admin_smoke.js）。
 *
 * 管理员密码从环境变量 ACADEMIC_ADMIN_PASSWORD 读取；若未设置则读取 /etc/academic-research/admin.env
 * （root 600）。密码/token/cookie 只在内存中使用，不打印、不写文件。
 *
 * 验证（本机回环 http://127.0.0.1:8766）：
 *  1) /api/health 200；未登录访问 /api/overview 401；静态首页 200 且 HTML 含后台界面元素
 *  2) POST /api/login 正确密码 → 200，Set-Cookie 带 HttpOnly/SameSite=Strict/Secure，返回 csrf_token
 *  3) 带会话 Cookie：GET /api/overview 200 ok；GET /api/keys 200 ok（只读，不输出内容）
 *  4) POST /api/logout 不带 CSRF → 403；带 CSRF → 200；旧 Cookie 再访问 /api/overview → 401
 * 输出一行 JSON 摘要（不含密码/CSRF/会话值）。
 */

const fs = require("fs");
const path = require("path");

const BASE = process.env.ACADEMIC_ADMIN_SMOKE_BASE || "http://127.0.0.1:8766";

function readPassword() {
  if (process.env.ACADEMIC_ADMIN_PASSWORD) return process.env.ACADEMIC_ADMIN_PASSWORD;
  const file = process.env.ACADEMIC_ADMIN_ENV_FILE || "/etc/academic-research/admin.env";
  const raw = fs.readFileSync(file, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?ACADEMIC_ADMIN_PASSWORD\s*=\s*(.*)\s*$/.exec(line);
    if (m) {
      let v = m[1].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (v) return v;
    }
  }
  throw new Error("未找到 ACADEMIC_ADMIN_PASSWORD（环境变量或 /etc/academic-research/admin.env）");
}

function cookieHeader(res) {
  const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
  return list;
}

async function run() {
  const password = readPassword();
  const checks = {};
  const health = await fetch(`${BASE}/api/health`);
  checks.health = { status: health.status, body: await health.json().catch(() => null) };

  const unauth = await fetch(`${BASE}/api/overview`);
  checks.unauth_overview = { status: unauth.status };

  const indexRes = await fetch(`${BASE}/`);
  const html = await indexRes.text();
  checks.index = {
    status: indexRes.status, content_type: indexRes.headers.get("content-type"),
    has_csp: Boolean(indexRes.headers.get("content-security-policy")),
    has_x_frame_options: indexRes.headers.get("x-frame-options"),
    contains_admin_title: html.includes("数据聚焦") || html.includes("接口文档"),
  };

  const loginRes = await fetch(`${BASE}/api/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }),
  });
  const loginJson = await loginRes.json().catch(() => ({}));
  const setCookies = cookieHeader(loginRes);
  const rawCookie = setCookies[0] || "";
  const cookie = rawCookie.split(";")[0];
  checks.login = {
    status: loginRes.status, ok: loginJson.ok === true,
    has_csrf: typeof loginJson.csrf_token === "string" && loginJson.csrf_token.length > 0,
    cookie_httponly: /httponly/i.test(rawCookie), cookie_samesite_strict: /samesite=strict/i.test(rawCookie),
    cookie_secure: /;\s*secure\b/i.test(rawCookie), cookie_path_root: /path=\//i.test(rawCookie),
  };
  const csrf = loginJson.csrf_token || "";
  const authHeaders = { Cookie: cookie };

  const overview = await fetch(`${BASE}/api/overview`, { headers: authHeaders });
  const overviewJson = await overview.json().catch(() => ({}));
  checks.overview = { status: overview.status, ok: overviewJson.ok === true };

  const keys = await fetch(`${BASE}/api/keys`, { headers: authHeaders });
  const keysJson = await keys.json().catch(() => ({}));
  checks.keys = { status: keys.status, ok: keysJson.ok === true, key_count: Array.isArray(keysJson.keys) ? keysJson.keys.length : null };

  const logoutNoCsrf = await fetch(`${BASE}/api/logout`, { method: "POST", headers: { ...authHeaders, "Content-Type": "application/json" }, body: "{}" });
  checks.logout_without_csrf = { status: logoutNoCsrf.status };

  const logout = await fetch(`${BASE}/api/logout`, { method: "POST", headers: { ...authHeaders, "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: "{}" });
  checks.logout = { status: logout.status, ok: (await logout.json().catch(() => ({}))).ok === true };

  const afterLogout = await fetch(`${BASE}/api/overview`, { headers: authHeaders });
  checks.after_logout_overview = { status: afterLogout.status };

  const failures = [];
  if (!(checks.health.status === 200 && checks.health.body && checks.health.body.ok === true)) failures.push("health");
  if (checks.unauth_overview.status !== 401) failures.push("unauth_overview");
  if (!(checks.index.status === 200 && checks.index.has_csp && checks.index.has_x_frame_options === "DENY" && checks.index.contains_admin_title)) failures.push("index");
  if (!(checks.login.status === 200 && checks.login.ok && checks.login.has_csrf && checks.login.cookie_httponly
    && checks.login.cookie_samesite_strict && checks.login.cookie_secure && checks.login.cookie_path_root)) failures.push("login");
  if (!(checks.overview.status === 200 && checks.overview.ok)) failures.push("overview");
  if (!(checks.keys.status === 200 && checks.keys.ok)) failures.push("keys");
  if (checks.logout_without_csrf.status !== 403) failures.push("logout_csrf");
  if (!(checks.logout.status === 200 && checks.logout.ok)) failures.push("logout");
  if (checks.after_logout_overview.status !== 401) failures.push("after_logout");
  return { ok: failures.length === 0, base: BASE, checks, failures };
}

run().then((out) => { console.log(JSON.stringify(out)); process.exitCode = out.ok ? 0 : 1; }).catch((err) => {
  console.log(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }));
  process.exitCode = 1;
});
