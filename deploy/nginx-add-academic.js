#!/usr/bin/env node
"use strict";

/**
 * 幂等给生产 nginx 站点配置添加 `/academic-api/` 反代 location（指向 127.0.0.1:8787，去掉前缀）。
 * 用法：node deploy/nginx-add-academic.js <nginx-conf-path>
 * - 已存在 `location /academic-api/` 则不改（changed:false）
 * - 在第一个 `location / {` 之前插入；写前保留调用方备份（本脚本只做原子写，不 reload nginx）
 */

const fs = require("fs");

const file = process.argv[2] || "/etc/nginx/conf.d/nginx-dashboard.conf";
const src = fs.readFileSync(file, "utf8");
if (src.includes("location /academic-api/")) {
  console.log(JSON.stringify({ changed: false, file, reason: "already-present" }));
  process.exit(0);
}
const block = [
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
].join("\n");
const marker = "    location / {";
const idx = src.indexOf(marker);
if (idx < 0) {
  console.error(JSON.stringify({ changed: false, error: "anchor-not-found", anchor: marker }));
  process.exit(1);
}
const out = src.slice(0, idx) + block + src.slice(idx);
const tmp = `${file}.academic-tmp-${process.pid}`;
fs.writeFileSync(tmp, out, "utf8");
fs.renameSync(tmp, file);
console.log(JSON.stringify({ changed: true, file }));
