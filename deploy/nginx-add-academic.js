#!/usr/bin/env node
"use strict";

/**
 * 幂等给生产 nginx 站点配置添加 academic-research 的反代 location：
 *  - /academic-api/   → http://127.0.0.1:8787/  （只读数据 API + MCP HTTP，--require-key）
 *  - /academic-admin/ → http://127.0.0.1:8766/  （管理后台，密码强制 + HttpOnly/Secure Cookie + CSRF + CSP）
 * 用法：node deploy/nginx-add-academic.js <nginx-conf-path>
 * - 两组 location 各自幂等：已存在则跳过；任一组缺失时在第一个 `location / {` 之前插入；返回 {changed, added}
 * - 本脚本只做原子写，不 reload nginx（由调用方备份 + nginx -t + systemctl reload）
 */

const fs = require("fs");

const file = process.argv[2] || "/etc/nginx/conf.d/nginx-dashboard.conf";
let src = fs.readFileSync(file, "utf8");
const added = [];

function block(lines) { return lines.join("\n") + "\n"; }

const API_BLOCK = block([
  "    # academic-research read-only data API (academic-api/ prefix stripped -> 127.0.0.1:8787)",
  "    location /academic-api/ {",
  "        proxy_pass http://127.0.0.1:8787/;",
  "        proxy_http_version 1.1;",
  "        proxy_set_header Host              $host;",
  "        proxy_set_header X-Real-IP         $remote_addr;",
  "        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;",
  "        proxy_set_header X-Forwarded-Proto https;",
  "        proxy_set_header Connection        \"\";",
  "        proxy_connect_timeout 10s;",
  "        proxy_read_timeout    120s;",
  "        proxy_send_timeout    120s;",
  "        proxy_buffering       off;",
  "    }",
  "",
  "",
]);

const ADMIN_BLOCK = block([
  "    # academic-research admin console (password login; HttpOnly+Secure cookie; CSRF; prefix stripped -> 127.0.0.1:8766)",
  "    location = /academic-admin { return 301 /academic-admin/; }",
  "    location /academic-admin/ {",
  "        proxy_pass http://127.0.0.1:8766/;",
  "        proxy_http_version 1.1;",
  "        proxy_set_header Host              $host;",
  "        proxy_set_header X-Real-IP         $remote_addr;",
  "        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;",
  "        proxy_set_header X-Forwarded-Proto https;",
  "        proxy_set_header Connection        \"\";",
  "        proxy_connect_timeout 10s;",
  "        proxy_read_timeout    120s;",
  "        proxy_send_timeout    120s;",
  "        proxy_buffering       off;",
  "        client_max_body_size  2m;",
  "    }",
  "",
  "",
]);

function insertBeforeRoot(blockText) {
  const marker = "    location / {";
  const idx = src.indexOf(marker);
  if (idx < 0) throw new Error("anchor-not-found: " + marker);
  src = src.slice(0, idx) + blockText + src.slice(idx);
}

// 注意：location /academic-api/ 也包含 "location /academic" 前缀，需用精确子串区分；
// admin 的两个 location 以 `location /academic-admin/` 与 `location = /academic-admin` 标识。
if (!src.includes("location /academic-api/")) { insertBeforeRoot(API_BLOCK); added.push("academic-api"); }
if (!src.includes("location /academic-admin/")) { insertBeforeRoot(ADMIN_BLOCK); added.push("academic-admin"); }

if (added.length === 0) {
  console.log(JSON.stringify({ changed: false, file, reason: "already-present" }));
  process.exit(0);
}
const tmp = `${file}.academic-tmp-${process.pid}`;
fs.writeFileSync(tmp, src, "utf8");
fs.renameSync(tmp, file);
console.log(JSON.stringify({ changed: true, file, added }));
