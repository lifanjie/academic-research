#!/usr/bin/env node
"use strict";

/**
 * 阿里云生产发布 CLI（本地开发机执行；SSH 密钥登录，不使用/不打印任何密码或 API Key 明文）。
 *
 * 目标主机：默认 root@47.116.72.228（阿里云 ECS，可用 --host / ACADEMIC_DEPLOY_HOST 覆盖）
 * 目标目录：/opt/academic-research；systemd 单元 academic-research-api.service（127.0.0.1:8787，4 worker，--require-key）
 *          与 academic-research-admin.service（127.0.0.1:8766，管理后台，密码来自 root 600 的 /etc/academic-research/admin.env，--cookie-secure）
 * 反向代理：/etc/nginx/conf.d/nginx-dashboard.conf 增加 location /academic-api/ → 127.0.0.1:8787/ 与
 *          /academic-admin/ → 127.0.0.1:8766/（HTTPS lifanjie.cn；后台前端自行补前缀）
 *
 * 子命令：
 *   node tools/release.js build [--out-dir releases] [--data-dir data] [--no-keys] [--allow-dirty]
 *       构建发布包：git 受控文件（当前 HEAD，要求工作区干净）+ data/ 归档全量 + logs/api_keys.json（哈希库）+ logs/key_orders.json（订单关联，默认包含）
 *       + deploy/ 文件；输出 releases/academic-research-<version>-<commit>-<ts>.tar.gz 与 .manifest.json（sha256）。
 *   node tools/release.js verify [bundle]
 *       校验发布包 sha256（对比 .manifest.json）与归档数据摘要。
 *   node tools/release.js deploy [--bundle <path>] [--sync-data] [--allow-dirty] [--skip-tests] [--host h] [--user u] [--remote-dir d]
 *       本地门禁（npm test / api:docs:check / data:docs:check）→ 构建（未指定 --bundle 时）→ scp 上传 → 远端 sha256 校验 →
 *       备份旧版本 → 解压（首次全量含 data/ 与 logs/；后续默认保留生产 data/ 与 logs/，--sync-data 可显式用本地数据覆盖）→
 *       npm ci --omit=dev → 归档 check → 重建并 verify DuckDB 读模型 → 安装/重启 systemd → 幂等添加 nginx 路由并 reload →
 *       服务端临时 Key 冒烟（deploy/prod_smoke.js，用完即撤销）→ 输出发布摘要。
 *   node tools/release.js status [--host h]
 *       只读查看生产服务/路由/数据/读模型/缓存状态。
 *   node tools/release.js rollback [--backup <dir>] [--host h]
 *       回滚到最近一次 /opt/academic-research-backup-*（或指定目录）并重启验证。
 *   node tools/release.js verify-data [--host h] [--data-dir data] [--json]
 *       只读对比本地 data/ 归档与生产 /opt/academic-research/data（manifest sha256 + 逐文件 sha256；排除追加型日志
 *       admin_audit.jsonl / aggregation_log.jsonl，并在结果中报告远端日志大小）。
 *   node tools/release.js sync-data [--force] [--host h] [--data-dir data]
 *       仅推送本地归档数据到生产：打包 data/manifest.json + 各能力 JSONL → scp + sha256 校验 → 远端检查远端归档
 *       是否为本地子集（否则中止，--force 可覆盖）→ 备份远端 data/ → 停 API/管理后台 → 仅覆盖归档文件（保留远端
 *       admin_audit.jsonl / aggregation_log.jsonl）→ check → 重建并 verify 读模型 → 重启 8787/8766 → prod/admin 冒烟。
 *
 * 发布包（releases/）已在 .gitignore 中，不入库；data/ 与 logs/ 同样不进入 git。
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const os = require("os");
const { spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const { DuckDBArchive } = require(path.join(ROOT, "src", "duckdb_archive.js"));
const DEFAULTS = {
  host: process.env.ACADEMIC_DEPLOY_HOST || "47.116.72.228",
  user: process.env.ACADEMIC_DEPLOY_USER || "root",
  remoteDir: process.env.ACADEMIC_DEPLOY_DIR || "/opt/academic-research",
  service: "academic-research-api",
  outDir: path.join(ROOT, "releases"),
  dataDir: path.join(ROOT, "data"),
  keysFile: path.join(ROOT, "logs", "api_keys.json"),
  ordersFile: path.join(ROOT, "logs", "key_orders.json"),
  port: 8787,
};
const SSH_OPTS = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=15"];

function run(cmd, args, opts) {
  const r = spawnSync(cmd, args, Object.assign({ encoding: "utf8", maxBuffer: 128 * 1024 * 1024 }, opts || {}));
  if (r.error) throw r.error;
  if (r.status !== 0 && !(opts && opts.allowFail)) {
    throw new Error(`${cmd} ${args.join(" ")} 失败（exit ${r.status}）：${(r.stderr || r.stdout || "").slice(0, 2000)}`);
  }
  return r;
}

function sha256File(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function parseArgs(argv) {
  const out = { cmd: argv[0] && !argv[0].startsWith("--") ? argv[0] : "status" };
  const start = argv[0] && !argv[0].startsWith("--") ? 1 : 0;
  for (let i = start; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out-dir") out.outDir = argv[++i];
    else if (a === "--data-dir") out.dataDir = argv[++i];
    else if (a === "--bundle") out.bundle = argv[++i];
    else if (a === "--host") out.host = argv[++i];
    else if (a === "--user") out.user = argv[++i];
    else if (a === "--remote-dir") out.remoteDir = argv[++i];
    else if (a === "--backup") out.backup = argv[++i];
    else if (a === "--no-keys") out.noKeys = true;
    else if (a === "--allow-dirty") out.allowDirty = true;
    else if (a === "--skip-tests") out.skipTests = true;
    else if (a === "--sync-data") out.syncData = true;
    else if (a === "--force") out.force = true;
    else if (a === "--json") out.json = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else throw new Error(`未知参数：${a}`);
  }
  return out;
}

function timestamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function readJson(file) { return JSON.parse(fs.readFileSync(file, "utf8")); }

function dataSummary(dataDir) {
  if (fs.existsSync(path.join(dataDir, "archive.duckdb")) && !fs.existsSync(path.join(dataDir, "manifest.json"))) {
    const stats = new DuckDBArchive(dataDir, { readOnly: true }).stats();
    const caps = Object.values(stats.capabilities || {});
    return { updated_at: stats.updated_at || null, record_schema: 2, capabilities: caps.length, records: caps.reduce((n, c) => n + Number(c.total_records || 0), 0), files: 1, bytes: fs.statSync(path.join(dataDir, "archive.duckdb")).size, archive_sha256: sha256File(path.join(dataDir, "archive.duckdb")) };
  }
  const m = readJson(path.join(dataDir, "manifest.json"));
  const caps = Object.keys(m.capabilities || {});
  let records = 0, files = 0;
  for (const c of Object.values(m.capabilities || {})) {
    records += Number(c.total_records) || 0;
    files += Object.keys(c.files || {}).length;
  }
  let bytes = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else bytes += fs.statSync(p).size; } };
  walk(dataDir);
  return { updated_at: m.updated_at || null, record_schema: m.record_schema || null, capabilities: caps.length, records, files, bytes, manifest_sha256: sha256File(path.join(dataDir, "manifest.json")) };
}

function buildRelease(opts) {
  const outDir = path.resolve(opts.outDir || DEFAULTS.outDir);
  const dataDir = path.resolve(opts.dataDir || DEFAULTS.dataDir);
  const status = run("git", ["status", "--porcelain"], { cwd: ROOT }).stdout.trim();
  if (status && !opts.allowDirty) throw new Error("工作区不干净：请先提交 git，或显式 --allow-dirty（不推荐发布未提交代码）");
  const commit = run("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT }).stdout.trim();
  const pkg = readJson(path.join(ROOT, "package.json"));
  const ts = timestamp();
  fs.mkdirSync(outDir, { recursive: true });
  const staging = path.join(outDir, `.staging-${ts}-${process.pid}`);
  fs.mkdirSync(staging, { recursive: true });
  const bundleName = `academic-research-${pkg.version}-${commit}-${ts}.tar.gz`;
  const bundlePath = path.join(outDir, bundleName);
  try {
    const tracked = run("git", ["ls-files", "-z"], { cwd: ROOT }).stdout.split("\0").filter(Boolean);
    for (const rel of tracked) {
      const src = path.join(ROOT, rel);
      if (!fs.existsSync(src)) continue;
      const dst = path.join(staging, rel);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
    }
    // 归档数据（source of truth）随包推送：避免生产重新从上游下载
    if (!fs.existsSync(path.join(dataDir, "manifest.json")) && !fs.existsSync(path.join(dataDir, "archive.duckdb"))) throw new Error(`归档 DuckDB 文件不存在：${dataDir}`);
    fs.cpSync(dataDir, path.join(staging, "data"), { recursive: true });
    let keysIncluded = false;
    const keysFile = path.join(ROOT, "logs", "api_keys.json");
    const ordersFile = path.join(ROOT, "logs", "key_orders.json");
    if (!opts.noKeys && fs.existsSync(keysFile)) {
      fs.mkdirSync(path.join(staging, "logs"), { recursive: true });
      fs.copyFileSync(keysFile, path.join(staging, "logs", "api_keys.json"));
      keysIncluded = true;
    }
    if (!opts.noKeys && fs.existsSync(ordersFile)) {
      fs.mkdirSync(path.join(staging, "logs"), { recursive: true });
      fs.copyFileSync(ordersFile, path.join(staging, "logs", "key_orders.json"));
    }
    for (const d of ["logs", ".cache/realtime", ".cache/provider", ".cache/readmodel"]) fs.mkdirSync(path.join(staging, d), { recursive: true });
    run("tar", ["-czf", bundlePath, "-C", staging, "."], { cwd: ROOT });
  } finally {
    try { fs.rmSync(staging, { recursive: true, force: true }); } catch (err) { /* ignore */ }
  }
  const manifest = {
    bundle: bundleName, path: bundlePath, sha256: sha256File(bundlePath), bytes: fs.statSync(bundlePath).size,
    version: pkg.version, commit, created_at: new Date().toISOString(), data: dataSummary(dataDir),
    keys_included: !opts.noKeys && fs.existsSync(DEFAULTS.keysFile),
    orders_included: !opts.noKeys && fs.existsSync(DEFAULTS.ordersFile), runtime: { node: process.version },
  };
  fs.writeFileSync(bundlePath + ".manifest.json", JSON.stringify(manifest, null, 2), "utf8");
  return manifest;
}

function verifyBundle(opts) {
  const outDir = path.resolve(opts.outDir || DEFAULTS.outDir);
  let bundle = opts.bundle ? path.resolve(opts.bundle) : "";
  if (!bundle) {
    const manifests = fs.existsSync(outDir) ? fs.readdirSync(outDir).filter((f) => f.endsWith(".tar.gz.manifest.json")).sort() : [];
    if (!manifests.length) throw new Error("releases/ 下没有发布包，请先 build");
    bundle = path.join(outDir, manifests[manifests.length - 1].replace(/\.manifest\.json$/, ""));
  }
  const manifestPath = bundle + ".manifest.json";
  const manifest = fs.existsSync(manifestPath) ? readJson(manifestPath) : null;
  const actual = sha256File(bundle);
  const ok = Boolean(manifest && manifest.sha256 === actual);
  return { ok, bundle, expected_sha256: manifest ? manifest.sha256 : null, actual_sha256: actual, bytes: fs.statSync(bundle).size, manifest };
}

function sshScript(host, user, script, opts) {
  return run("ssh", [...SSH_OPTS, `${user}@${host}`, "bash -s"], { input: script, timeout: (opts && opts.timeoutMs) || 300000 });
}

function deploy(opts) {
  const host = opts.host || DEFAULTS.host, user = opts.user || DEFAULTS.user;
  const remoteDir = opts.remoteDir || DEFAULTS.remoteDir;
  const log = [];
  if (!opts.skipTests) {
    for (const cmdArgs of [["test"], ["run", "api:docs:check"], ["run", "data:docs:check"]]) {
      const r = spawnSync("npm", cmdArgs, { cwd: ROOT, encoding: "utf8", maxBuffer: 128 * 1024 * 1024, shell: process.platform === "win32" });
      log.push({ step: `npm ${cmdArgs.join(" ")}`, exit: r.status });
      if (r.status !== 0) {
        return { ok: false, failed_at: `npm ${cmdArgs.join(" ")}`, log, stderr_tail: String(r.stderr || r.stdout || "").slice(-1500) };
      }
    }
  }
  let manifest;
  let bundle;
  if (opts.bundle) {
    bundle = path.resolve(opts.bundle);
    const v = verifyBundle({ bundle });
    if (!v.ok) return { ok: false, failed_at: "local_verify", log, verify: v };
    manifest = v.manifest || {};
  } else {
    manifest = buildRelease(opts);
    bundle = manifest.path;
    log.push({ step: "build", bundle: manifest.bundle, sha256: manifest.sha256, bytes: manifest.bytes });
  }
  const ts = timestamp();
  const remoteBundle = "/opt/academic-research-deploy-new.tar.gz";
  // 1) upload + remote sha256 verify
  const scp = spawnSync("scp", [...SSH_OPTS, bundle, `${user}@${host}:${remoteBundle}`], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (scp.status !== 0) return { ok: false, failed_at: "scp", log, stderr: String(scp.stderr || "").slice(0, 1500) };
  const remoteSha = sshScript(host, user, `sha256sum ${remoteBundle} | awk '{print $1}'`, { timeoutMs: 60000 }).stdout.trim();
  if (remoteSha !== manifest.sha256) return { ok: false, failed_at: "remote_sha256", local: manifest.sha256, remote: remoteSha };
  log.push({ step: "upload+verify", remote_sha256: remoteSha });

  const script = `#!/bin/bash
REMOTE_DIR="${remoteDir}"
SERVICE="${DEFAULTS.service}"
BUNDLE="${remoteBundle}"
TS="${ts}"
SYNC_DATA="${opts.syncData ? "1" : "0"}"
EXPECTED_SHA="${manifest.sha256}"
echo "[release] host=$(hostname) ts=$TS remote_dir=$REMOTE_DIR sync_data=$SYNC_DATA"
echo "[1/8] verify sha256"
echo "$EXPECTED_SHA  $BUNDLE" | sha256sum -c - || exit 11
BACKUP=""
if [ -d "$REMOTE_DIR" ]; then
  BACKUP="$REMOTE_DIR-backup-$TS"
  systemctl stop "$SERVICE" 2>/dev/null || true
  cp -a "$REMOTE_DIR" "$BACKUP" || exit 12
  echo "[2/8] backup=$BACKUP size=$(du -sh "$BACKUP" | cut -f1)"
else
  echo "[2/8] fresh install (no previous $REMOTE_DIR)"
fi
mkdir -p "$REMOTE_DIR" || exit 13
echo "[3/8] extract"
if { [ -f "$REMOTE_DIR/data/manifest.json" ] || [ -f "$REMOTE_DIR/data/archive.duckdb" ]; } && [ "$SYNC_DATA" != "1" ]; then
  tar -xzf "$BUNDLE" -C "$REMOTE_DIR" --exclude='./data' --exclude='./data/*' --exclude='./logs' --exclude='./logs/*' || exit 14
  echo "preserved remote data/ and logs/"
else
  tar -xzf "$BUNDLE" -C "$REMOTE_DIR" || exit 14
  echo "extracted code + data/ + logs/ from bundle"
  if [ -n "$BACKUP" ]; then
    for f in admin_audit.jsonl aggregation_log.jsonl; do
      if [ -f "$BACKUP/data/$f" ]; then cp -a "$BACKUP/data/$f" "$REMOTE_DIR/data/$f" || exit 14; fi
    done
    echo "restored remote admin_audit.jsonl / aggregation_log.jsonl from backup (append-only logs preserved)"
  fi
fi
cd "$REMOTE_DIR" || exit 15
export PATH="/usr/local/bin:$PATH"
echo "[4/8] npm ci --omit=dev (node $(node -v), npm $(npm -v))"
npm ci --omit=dev --no-audit --no-fund --loglevel=error || exit 16
if [ "$SYNC_DATA" = "1" ] && [ -n "$BACKUP" ] && [ -f "$BACKUP/data/archive.duckdb" ] && [ -f "$REMOTE_DIR/data/archive.duckdb" ]; then
  echo "[4b/8] merge previous production logs into synced DuckDB archive"
  node tools/merge_archive_logs.js --from "$BACKUP/data/archive.duckdb" --to "$REMOTE_DIR/data/archive.duckdb" --backup-dir /tmp/academic-log-merge-$TS --json > /tmp/academic-log-merge-$TS.json || exit 16
  node -e 'const fs=require("fs");const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));console.log(JSON.stringify({logs_inserted:j.inserted,logs_total:j.target_logs_after,records:j.target_records}));if(!j.ok)process.exit(1)' /tmp/academic-log-merge-$TS.json || exit 16
fi
echo "[5/8] archive check"
node tools/academic_data_ops.js check --json > /tmp/academic-check-$TS.json 2>/dev/null || { echo "check exited nonzero"; node tools/academic_data_ops.js check 2>&1 | tail -5; exit 17; }
node -e 'const fs=require("fs");const j=JSON.parse(fs.readFileSync("/tmp/academic-check-"+"${ts}"+".json","utf8").replace(/^\\uFEFF/,"").trim());console.log(JSON.stringify({check:j.ok,errors:j.archive.errors.length,records:j.archive.summary.parsed_records,capabilities:j.archive.summary.capabilities,files:j.archive.summary.files,legacy:j.archive.summary.legacy_records,v2:j.archive.summary.schema_v2_records}));if(!j.ok)process.exit(1)' || exit 17
echo "[6/8] read model build + verify"
node tools/read_model.js build --json > /tmp/academic-readmodel-$TS.json || { echo "read model build failed"; tail -20 /tmp/academic-readmodel-$TS.json; exit 18; }
node -e 'const fs=require("fs");const j=JSON.parse(fs.readFileSync("/tmp/academic-readmodel-"+"${ts}"+".json","utf8").replace(/^\\uFEFF/,"").trim());console.log(JSON.stringify({read_model_action:j.action,file:j.model.file,rows:j.model.rows,version:j.model.version,engine:j.model.engine,reused:j.model.reused}));' || exit 18
node tools/read_model.js verify | tail -1 || exit 19
echo "[7/8] systemd units + nginx"
install -m 0644 "$REMOTE_DIR/deploy/academic-research-api.service" /etc/systemd/system/academic-research-api.service || exit 20
install -m 0644 "$REMOTE_DIR/deploy/academic-research-admin.service" /etc/systemd/system/academic-research-admin.service || exit 20
mkdir -p /etc/academic-research || exit 20
if [ ! -f /etc/academic-research/admin.env ]; then
  ADMIN_PASS=$(node -e 'console.log(require("crypto").randomBytes(24).toString("hex"))') || exit 20
  ( umask 077; printf 'ACADEMIC_ADMIN_PASSWORD=%s\n' "$ADMIN_PASS" > /etc/academic-research/admin.env ) || exit 20
  unset ADMIN_PASS
  echo "admin env created at /etc/academic-research/admin.env (0600; password not printed)"
else
  chmod 600 /etc/academic-research/admin.env
  echo "admin env existing (preserved; password not printed)"
fi
systemctl daemon-reload || exit 20
systemctl enable "$SERVICE" >/dev/null 2>&1 || true
systemctl enable academic-research-admin >/dev/null 2>&1 || true
systemctl restart "$SERVICE" || exit 21
sleep 3
systemctl is-active "$SERVICE" || { journalctl -u "$SERVICE" -n 30 --no-pager; exit 21; }
systemctl restart academic-research-admin || exit 21
sleep 2
systemctl is-active academic-research-admin || { journalctl -u academic-research-admin -n 30 --no-pager; exit 21; }
NG=/etc/nginx/conf.d/nginx-dashboard.conf
if ! grep -q 'location /academic-api/' "$NG" || ! grep -q 'location /academic-admin/' "$NG"; then
  cp -a "$NG" "$NG.bak-academic-$TS" || exit 22
  node deploy/nginx-add-academic.js "$NG" || exit 22
  if ! nginx -t >/tmp/academic-nginx-$TS.txt 2>&1; then echo "nginx -t failed"; cat /tmp/academic-nginx-$TS.txt; cp -a "$NG.bak-academic-$TS" "$NG"; exit 23; fi
  systemctl reload nginx || exit 23
  echo "nginx routes ensured (api + admin) + reloaded"
else
  echo "nginx routes already present (api + admin)"
fi
echo "[8/8] smoke"
node deploy/prod_smoke.js > /tmp/academic-smoke-$TS.json || { echo "prod_smoke failed"; cat /tmp/academic-smoke-$TS.json; exit 24; }
cat /tmp/academic-smoke-$TS.json
echo
if [ -f deploy/prod_python_smoke.js ]; then
  echo "[python-smoke] AKShare/BaoStock bridge (non-blocking; 1 upstream call each)"
  AKSHARE_PYTHON=/opt/academic-research-venv/bin/python BAOSTOCK_PYTHON=/opt/academic-research-venv/bin/python node deploy/prod_python_smoke.js > /tmp/academic-python-smoke-$TS.json 2>/tmp/academic-python-smoke-$TS.err || true
  cat /tmp/academic-python-smoke-$TS.json 2>/dev/null || true
  echo
fi
echo "[admin-smoke]"
node deploy/prod_admin_smoke.js > /tmp/academic-admin-smoke-$TS.json || { echo "prod_admin_smoke failed"; cat /tmp/academic-admin-smoke-$TS.json; exit 25; }
cat /tmp/academic-admin-smoke-$TS.json
echo
echo "local_health=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/api/v1/health)"
echo "public_health=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-api/api/v1/health)"
echo "public_metrics_no_key=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-api/api/v1/metrics)"
echo "public_admin_redirect=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-admin)"
echo "public_admin_html=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-admin/)"
echo "public_admin_js=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-admin/admin.js)"
echo "public_admin_api_no_cookie=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-admin/api/overview)"
echo "admin_service=$(systemctl is-active academic-research-admin) admin_enabled=$(systemctl is-enabled academic-research-admin 2>/dev/null)"
echo "service=$(systemctl is-active $SERVICE) enabled=$(systemctl is-enabled $SERVICE 2>/dev/null)"
echo "workers=$(pgrep -P $(systemctl show -p MainPID --value $SERVICE) -f 'api/server.js' | wc -l)"
echo "source_commit=$(grep -oE 'academic-research-[0-9.]+-[0-9a-f]+-[0-9-]+' /opt/academic-research/package.json >/dev/null 2>&1; echo ${manifest.commit})"
echo "release_backup=$BACKUP"
echo "ACADEMIC_RELEASE_OK"
`;
  const remote = sshScript(host, user, script, { timeoutMs: 600000 });
  const stdout = remote.stdout || "";
  const ok = remote.status === 0 && stdout.includes("ACADEMIC_RELEASE_OK");
  return { ok, host, remote_dir: remoteDir, bundle: manifest.bundle, sha256: manifest.sha256, backup: (stdout.match(/release_backup=(.*)/) || [])[1] || null, remote_exit: remote.status, log, stdout_tail: stdout.slice(-6000), stderr_tail: (remote.stderr || "").slice(-3000) };
}

function localArchiveEntries(dataDir) {
  const manifestPath = path.join(dataDir, "manifest.json");
  const duckPath = path.join(dataDir, "archive.duckdb");
  if (!fs.existsSync(manifestPath) && fs.existsSync(duckPath)) return [{ rel: "archive.duckdb", abs: duckPath }];
  const manifest = readJson(manifestPath);
  const entries = [{ rel: "manifest.json", abs: manifestPath }];
  const seen = new Set(["manifest.json"]);
  for (const info of Object.values(manifest.capabilities || {})) {
    for (const f of Object.values(info.files || {})) {
      const rel = String((f && f.file) || "").replace(/\\/g, "/");
      if (!rel || seen.has(rel)) continue;
      seen.add(rel);
      entries.push({ rel, abs: path.join(dataDir, ...rel.split("/")) });
    }
  }
  const walk = (dir, prefix) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) { walk(abs, rel); continue; }
      if (e.name === "admin_audit.jsonl" || e.name === "aggregation_log.jsonl" || seen.has(rel)) continue;
      seen.add(rel);
      entries.push({ rel, abs });
    }
  };
  walk(dataDir, "");
  return entries;
}

function verifyData(opts) {
  const host = opts.host || DEFAULTS.host, user = opts.user || DEFAULTS.user;
  const remoteDir = opts.remoteDir || DEFAULTS.remoteDir;
  const dataDir = path.resolve(opts.dataDir || DEFAULTS.dataDir);
  const entries = localArchiveEntries(dataDir).map((e) => {
    if (!fs.existsSync(e.abs)) throw new Error(`本地归档文件缺失：${e.abs}`);
    return { rel: e.rel, sha256: sha256File(e.abs), bytes: fs.statSync(e.abs).size };
  });
  const localArchiveSha = entries.find((e) => e.rel === "archive.duckdb")?.sha256 || entries.find((e) => e.rel === "manifest.json")?.sha256;
  const duckEntry = entries.find((e) => e.rel === "archive.duckdb");
  let localRecordsDigest = null;
  if (duckEntry) {
    try {
      localRecordsDigest = JSON.parse(run(process.execPath, [
        path.join(ROOT, "tools", "duckdb_archive_digest.js"),
        "--archive", path.join(dataDir, "archive.duckdb"), "--json",
      ], { cwd: ROOT }).stdout);
    } catch (err) {
      localRecordsDigest = { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }
  const coverage = dataSummary(dataDir);
const script = `cd "${remoteDir}/data" || exit 1
echo "ARCHIVE_SHA $(sha256sum archive.duckdb 2>/dev/null | awk '{print $1}')"
echo "MANIFEST_SHA $(sha256sum manifest.json 2>/dev/null | awk '{print $1}')"
find . -type f ! -name manifest.json ! -name admin_audit.jsonl ! -name aggregation_log.jsonl -print0 | sort -z | xargs -0 sha256sum
echo "LOG_SIZES $(stat -c '%n:%s:%y' admin_audit.jsonl 2>/dev/null || echo 'admin_audit.jsonl:missing') | $(stat -c '%n:%s:%y' aggregation_log.jsonl 2>/dev/null || echo 'aggregation_log.jsonl:missing')"
if [ -f "${remoteDir}/data/archive.duckdb" ]; then
  echo "RECORD_DIGEST_JSON $(node "${remoteDir}/tools/duckdb_archive_digest.js" --archive "${remoteDir}/data/archive.duckdb" --json)"
fi`;
  const r = sshScript(host, user, script, { timeoutMs: 120000 });
  const remoteMap = new Map();
  let remoteManifestSha = null, remoteArchiveSha = null, logSizes = "", remoteRecordsDigest = null;
  for (const rawLine of String(r.stdout || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("MANIFEST_SHA ")) { remoteManifestSha = line.slice("MANIFEST_SHA ".length).trim(); continue; }
    if (line.startsWith("ARCHIVE_SHA ")) { remoteArchiveSha = line.slice("ARCHIVE_SHA ".length).trim(); continue; }
    if (line.startsWith("LOG_SIZES ")) { logSizes = line.slice("LOG_SIZES ".length); continue; }
    if (line.startsWith("RECORD_DIGEST_JSON ")) {
      try { remoteRecordsDigest = JSON.parse(line.slice("RECORD_DIGEST_JSON ".length)); } catch (err) { /* leave null */ }
      continue;
    }
    const m = /^([0-9a-f]{64})\s+\*?\.\/(.+)$/.exec(line);
    if (m) remoteMap.set(m[2].replace(/\\/g, "/"), m[1]);
  }
  const localMap = new Map(entries.map((e) => [e.rel, e.sha256]));
  const missingOnRemote = [], contentMismatch = [], extraOnRemote = [];
  for (const e of entries) {
    if (e.rel === "manifest.json") continue; // manifest 在上方通过 MANIFEST_SHA 单独比对
    if (!remoteMap.has(e.rel)) missingOnRemote.push(e.rel);
    else if (remoteMap.get(e.rel) !== e.sha256) contentMismatch.push(e.rel);
  }
  for (const rel of remoteMap.keys()) if (!localMap.has(rel)) extraOnRemote.push(rel);
  const expectedSha = entries.some((e) => e.rel === "archive.duckdb") ? localArchiveSha : localArchiveSha;
  const actualSha = entries.some((e) => e.rel === "archive.duckdb") ? remoteArchiveSha : remoteManifestSha;
  const rawRecordsMatch = Boolean(actualSha && expectedSha && actualSha === expectedSha);
  const logicalRecordsMatch = Boolean(duckEntry && localRecordsDigest && localRecordsDigest.ok
    && remoteRecordsDigest && remoteRecordsDigest.ok
    && localRecordsDigest.records === remoteRecordsDigest.records
    && localRecordsDigest.records === coverage.records
    && localRecordsDigest.digest === remoteRecordsDigest.digest);
  const logicalFilesClean = missingOnRemote.length === 0 && extraOnRemote.length === 0
    && contentMismatch.every((rel) => rel === "archive.duckdb");
  const ok = r.status === 0 && missingOnRemote.length === 0 && extraOnRemote.length === 0
    && ((rawRecordsMatch && contentMismatch.length === 0) || (logicalRecordsMatch && logicalFilesClean));
  return {
    ok, host, remote_dir: remoteDir,
    local: { manifest_sha256: localArchiveSha, records: coverage.records, capabilities: coverage.capabilities, files: coverage.files, archive_files: entries.length },
    remote: { manifest_sha256: remoteArchiveSha || remoteManifestSha, files_listed: remoteMap.size, append_logs: logSizes },
    logical_records: {
      checked: Boolean(duckEntry), ok: logicalRecordsMatch, raw_sha_match: rawRecordsMatch,
      local_records: localRecordsDigest && localRecordsDigest.ok ? localRecordsDigest.records : null,
      remote_records: remoteRecordsDigest && remoteRecordsDigest.ok ? remoteRecordsDigest.records : null,
      local_digest: localRecordsDigest && localRecordsDigest.ok ? localRecordsDigest.digest : null,
      remote_digest: remoteRecordsDigest && remoteRecordsDigest.ok ? remoteRecordsDigest.digest : null,
    },
    differences: {
      missing_on_remote: missingOnRemote.slice(0, 50), missing_on_remote_count: missingOnRemote.length,
      content_mismatch: contentMismatch.slice(0, 50), content_mismatch_count: contentMismatch.length,
      extra_on_remote: extraOnRemote.slice(0, 50), extra_on_remote_count: extraOnRemote.length,
    },
    remote_exit: r.status, stderr_tail: String(r.stderr || "").slice(-1000),
  };
}

/** DuckDB-only 归档的数据同步：单文件 archive.duckdb 上传、计数守卫、备份、原子替换、合并旧 logs、验证。 */
function syncDuckDBData(opts, ctx) {
  const host = opts.host || DEFAULTS.host, user = opts.user || DEFAULTS.user;
  const remoteDir = opts.remoteDir || DEFAULTS.remoteDir;
  const dataDir = ctx.dataDir, outDir = ctx.outDir, entries = ctx.entries;
  const ts = timestamp();
  const staging = path.join(outDir, `.data-sync-duckdb-${ts}-${process.pid}`);
  fs.mkdirSync(staging, { recursive: true });
  const bundlePath = path.join(outDir, `data-sync-duckdb-${ts}.tar.gz`);
  const archivePath = path.join(dataDir, "archive.duckdb");
  try {
    fs.copyFileSync(archivePath, path.join(staging, "archive.duckdb"));
    run("tar", ["-czf", bundlePath, "-C", staging, "."], { cwd: ROOT });
  } finally {
    try { fs.rmSync(staging, { recursive: true, force: true }); } catch (err) { /* ignore */ }
  }
  const bundleSha = sha256File(bundlePath);
  const localArchiveSha = sha256File(archivePath);
  const coverage = dataSummary(dataDir);
  const remoteBundle = "/opt/academic-research-data-sync-duckdb-new.tar.gz";
  const scp = spawnSync("scp", [...SSH_OPTS, bundlePath, `${user}@${host}:${remoteBundle}`], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (scp.status !== 0) return { ok: false, failed_at: "scp", stderr: String(scp.stderr || "").slice(0, 1500) };
  const remoteSha = sshScript(host, user, `sha256sum ${remoteBundle} | awk '{print $1}'`, { timeoutMs: 60000 }).stdout.trim();
  if (remoteSha !== bundleSha) return { ok: false, failed_at: "remote_sha256", local: bundleSha, remote: remoteSha };

  const script = `#!/bin/bash
REMOTE_DIR="${remoteDir}"
BUNDLE="${remoteBundle}"
TS="${ts}"
FORCE="${opts.force ? "1" : "0"}"
EXPECTED_BUNDLE_SHA="${bundleSha}"
EXPECTED_ARCHIVE_SHA="${localArchiveSha}"
echo "[data-sync-duckdb] host=$(hostname) ts=$TS remote_dir=$REMOTE_DIR force=$FORCE"
echo "[1/5] verify upload sha256 + staged archive"
echo "$EXPECTED_BUNDLE_SHA  $BUNDLE" | sha256sum -c - || exit 51
TMP="/tmp/academic-data-sync-duckdb-$TS"
rm -rf "$TMP" || exit 52
mkdir -p "$TMP" || exit 52
tar -xzf "$BUNDLE" -C "$TMP" || exit 52
STAGED_SHA=$(sha256sum "$TMP/archive.duckdb" | awk '{print $1}')
if [ "$STAGED_SHA" != "$EXPECTED_ARCHIVE_SHA" ]; then echo "staged archive sha mismatch"; exit 52; fi
cd "$REMOTE_DIR" || exit 53
export PATH="/usr/local/bin:$PATH"
BACKUP=""
if [ -f "$REMOTE_DIR/data/archive.duckdb" ]; then
  echo "[2/5] compare remote DuckDB counts with local staged archive"
  GUARD=$(node - "$REMOTE_DIR/data/archive.duckdb" "$TMP/archive.duckdb" "$FORCE" <<'NODE'
const { inspectArchive } = require('./tools/duckdb_archive_digest.js');
(async () => {
  const remote = await inspectArchive(process.argv[2], { countsOnly: true });
  const local = await inspectArchive(process.argv[3], { countsOnly: true });
  const force = process.argv[4] === '1';
  const issues = [];
  for (const [c, n] of Object.entries(remote.capabilities || {})) {
    const ln = Number((local.capabilities || {})[c] || 0);
    if (n > ln) issues.push(c + ': remote ' + n + ' > local ' + ln);
  }
  for (const [c, n] of Object.entries(local.capabilities || {})) {
    if (n > 0 && !(remote.capabilities || {})[c]) issues.push(c + ': local-only capability ' + n + ' records');
  }
  console.log(JSON.stringify({
    ok: issues.length === 0, force, remote_records: remote.records, local_records: local.records,
    remote_capabilities: Object.keys(remote.capabilities || {}).length,
    local_capabilities: Object.keys(local.capabilities || {}).length,
    issues: issues.slice(0, 30)
  }));
})().catch((e) => { console.log(JSON.stringify({ ok: false, error: e.message })); process.exit(1); });
NODE
)
  GUARD_OK=$(echo "$GUARD" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).ok?"1":"0")}catch(e){console.log("0")}})')
  echo "guard=$GUARD"
  if [ "$GUARD_OK" != "1" ] && [ "$FORCE" != "1" ]; then echo "ABORT: remote archive has records not in local staged archive; review and use --force to override"; rm -rf "$TMP"; exit 54; fi
  BACKUP="$REMOTE_DIR-data-backup-$TS"
  cp -a "$REMOTE_DIR/data" "$BACKUP" || { rm -rf "$TMP"; exit 55; }
  echo "data_backup=$BACKUP size=$(du -sh "$BACKUP" | cut -f1)"
else
  echo "[2/5] no existing remote DuckDB data (fresh data sync)"
fi
echo "[3/5] stop API/admin + replace archive.duckdb + merge production logs"
systemctl stop academic-research-api 2>/dev/null || true
systemctl stop academic-research-admin 2>/dev/null || true
mkdir -p "$REMOTE_DIR/data" || exit 56
cp "$TMP/archive.duckdb" "$REMOTE_DIR/data/archive.duckdb.new-$TS" || { echo "copy staged archive failed"; systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; rm -rf "$TMP"; exit 56; }
mv "$REMOTE_DIR/data/archive.duckdb.new-$TS" "$REMOTE_DIR/data/archive.duckdb" || { echo "replace archive failed"; systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; rm -rf "$TMP"; exit 56; }
if [ -n "$BACKUP" ] && [ -f "$BACKUP/archive.duckdb" ]; then
  node tools/merge_archive_logs.js --from "$BACKUP/archive.duckdb" --to "$REMOTE_DIR/data/archive.duckdb" --backup-dir "/tmp/academic-log-merge-$TS" --json > /tmp/academic-datasync-logmerge-$TS.json || { echo "merge logs failed"; systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; rm -rf "$TMP"; exit 57; }
  node -e 'const fs=require("fs");const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));console.log(JSON.stringify({logs_inserted:j.inserted,logs_total:j.target_logs_after,records:j.target_records}));if(!j.ok)process.exit(1)' /tmp/academic-datasync-logmerge-$TS.json || { systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; rm -rf "$TMP"; exit 57; }
fi
rm -rf "$TMP"
echo "data_archive_sha=$(sha256sum "$REMOTE_DIR/data/archive.duckdb" | awk '{print $1}')"
echo "[4/5] archive check + read model rebuild/verify"
node tools/academic_data_ops.js check --json > /tmp/academic-datasync-check-$TS.json 2>/dev/null || { echo "check failed"; node tools/academic_data_ops.js check 2>&1 | tail -5; systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; exit 58; }
node -e 'const fs=require("fs");const j=JSON.parse(fs.readFileSync("/tmp/academic-datasync-check-"+"${ts}"+".json","utf8").replace(/^\\uFEFF/,"").trim());console.log(JSON.stringify({check:j.ok,errors:j.archive.errors.length,records:j.archive.summary.parsed_records,capabilities:j.archive.summary.capabilities,files:j.archive.summary.files,legacy:j.archive.summary.legacy_records,v2:j.archive.summary.schema_v2_records}));if(!j.ok)process.exit(1)' || { systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; exit 58; }
node tools/read_model.js build --json > /tmp/academic-datasync-model-$TS.json || { echo "read model build failed"; tail -20 /tmp/academic-datasync-model-$TS.json; systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; exit 59; }
node -e 'const fs=require("fs");const j=JSON.parse(fs.readFileSync("/tmp/academic-datasync-model-"+"${ts}"+".json","utf8").replace(/^\\uFEFF/,"").trim());console.log(JSON.stringify({read_model_action:j.action,file:j.model.file,rows:j.model.rows,version:j.model.version,engine:j.model.engine,reused:j.model.reused}));' || exit 59
node tools/read_model.js verify | tail -1 || { systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; exit 60; }
echo "[5/5] restart services + smoke"
systemctl start academic-research-api || exit 61
systemctl start academic-research-admin || exit 62
sleep 3
echo "api_service=$(systemctl is-active academic-research-api) admin_service=$(systemctl is-active academic-research-admin)"
echo "api_local_health=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/api/v1/health) admin_local_health=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8766/api/health)"
echo "api_public_health=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-api/api/v1/health) admin_public_html=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-admin/)"
echo "api_public_metrics_no_key=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-api/api/v1/metrics) admin_public_api_no_cookie=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-admin/api/overview)"
node deploy/prod_smoke.js > /tmp/academic-datasync-smoke-$TS.json || { echo "prod_smoke failed"; cat /tmp/academic-datasync-smoke-$TS.json; exit 63; }
echo "api_smoke_ok=$(cat /tmp/academic-datasync-smoke-$TS.json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s.replace(/^\\uFEFF/,"").trim()).ok===true?"true":"false")}catch(e){console.log("false")}})')"
node deploy/prod_admin_smoke.js > /tmp/academic-datasync-admin-$TS.json || { echo "prod_admin_smoke failed"; cat /tmp/academic-datasync-admin-$TS.json; exit 64; }
echo "admin_smoke_ok=$(cat /tmp/academic-datasync-admin-$TS.json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s.replace(/^\\uFEFF/,"").trim()).ok===true?"true":"false")}catch(e){console.log("false")}})')"
echo "data_backup=$BACKUP"
echo "ACADEMIC_DATASYNC_OK"
`;
  const remote = sshScript(host, user, script, { timeoutMs: 300000 });
  const stdout = remote.stdout || "";
  return {
    ok: remote.status === 0 && stdout.includes("ACADEMIC_DATASYNC_OK"),
    host, remote_dir: remoteDir, mode: "duckdb", bundle: path.basename(bundlePath),
    local_archive_files: entries.length, bundle_sha256: bundleSha,
    local_archive_sha256: localArchiveSha, local_records: coverage.records,
    data_backup: (stdout.match(/data_backup=(.*)/) || [])[1] || null,
    remote_exit: remote.status, stdout_tail: stdout.slice(-5000), stderr_tail: String(remote.stderr || "").slice(-2000),
  };
}

function syncData(opts) {
  const host = opts.host || DEFAULTS.host, user = opts.user || DEFAULTS.user;
  const remoteDir = opts.remoteDir || DEFAULTS.remoteDir;
  const dataDir = path.resolve(opts.dataDir || DEFAULTS.dataDir);
  const outDir = path.resolve(opts.outDir || DEFAULTS.outDir);
  const ts = timestamp();
  fs.mkdirSync(outDir, { recursive: true });
  const staging = path.join(outDir, `.data-sync-${ts}-${process.pid}`);
  fs.mkdirSync(staging, { recursive: true });
  const bundlePath = path.join(outDir, `data-sync-${ts}.tar.gz`);
  const entries = localArchiveEntries(dataDir);
  if (entries.length === 1 && entries[0].rel === "archive.duckdb") {
    return syncDuckDBData(opts, { dataDir, outDir, entries });
  }
  try {
    for (const e of entries) {
      if (!fs.existsSync(e.abs)) throw new Error(`本地归档文件缺失：${e.abs}`);
      const dst = path.join(staging, ...e.rel.split("/"));
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(e.abs, dst);
    }
    run("tar", ["-czf", bundlePath, "-C", staging, "."], { cwd: ROOT });
  } finally {
    try { fs.rmSync(staging, { recursive: true, force: true }); } catch (err) { /* ignore */ }
  }
  const bundleSha = sha256File(bundlePath);
  const localManifestSha = fs.existsSync(path.join(dataDir, "archive.duckdb"))
    ? sha256File(path.join(dataDir, "archive.duckdb"))
    : sha256File(path.join(dataDir, "manifest.json"));
  const coverage = dataSummary(dataDir);
  const remoteBundle = "/opt/academic-research-data-sync-new.tar.gz";
  const scp = spawnSync("scp", [...SSH_OPTS, bundlePath, `${user}@${host}:${remoteBundle}`], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (scp.status !== 0) return { ok: false, failed_at: "scp", stderr: String(scp.stderr || "").slice(0, 1500) };
  const remoteSha = sshScript(host, user, `sha256sum ${remoteBundle} | awk '{print $1}'`, { timeoutMs: 60000 }).stdout.trim();
  if (remoteSha !== bundleSha) return { ok: false, failed_at: "remote_sha256", local: bundleSha, remote: remoteSha };
  const script = `#!/bin/bash
REMOTE_DIR="${remoteDir}"
BUNDLE="${remoteBundle}"
TS="${ts}"
FORCE="${opts.force ? "1" : "0"}"
EXPECTED_SHA="${bundleSha}"
EXPECTED_MANIFEST_SHA="${localManifestSha}"
echo "[data-sync] host=$(hostname) ts=$TS remote_dir=$REMOTE_DIR archive_files=${entries.length - 1} force=$FORCE"
echo "[1/5] verify upload sha256 + staged manifest"
echo "$EXPECTED_SHA  $BUNDLE" | sha256sum -c - || exit 51
TMP="/tmp/academic-data-sync-$TS"
rm -rf "$TMP" || exit 52
mkdir -p "$TMP" || exit 52
tar -xzf "$BUNDLE" -C "$TMP" || exit 52
STAGED_SHA=$(sha256sum "$TMP/manifest.json" | awk '{print $1}')
if [ "$STAGED_SHA" != "$EXPECTED_MANIFEST_SHA" ]; then echo "staged manifest sha mismatch"; exit 52; fi
cd "$REMOTE_DIR" || exit 53
export PATH="/usr/local/bin:$PATH"
BACKUP=""
if [ -f "$REMOTE_DIR/data/manifest.json" ]; then
  echo "[2/5] compare remote archive with local staged manifest"
  GUARD=$(node - "$REMOTE_DIR/data/manifest.json" "$TMP/manifest.json" "$FORCE" <<'NODE'
const fs = require("fs");
const remote = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const local = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
const force = process.argv[4] === "1";
const rcap = remote.capabilities || {}, lcap = local.capabilities || {};
const issues = [];
let remoteTotal = 0, localTotal = 0, remoteCaps = 0, localCaps = 0;
for (const [c, info] of Object.entries(rcap)) {
  const n = Number(info.total_records) || 0; remoteTotal += n; if (n > 0) remoteCaps++;
  const ln = Number((lcap[c] || {}).total_records) || 0;
  if (n > ln) issues.push(c + ": remote " + n + " > local " + ln);
}
for (const [c, info] of Object.entries(lcap)) {
  const n = Number(info.total_records) || 0; localTotal += n; if (n > 0) localCaps++;
  if (n > 0 && !rcap[c]) issues.push(c + ": local-only capability " + n + " records");
}
console.log(JSON.stringify({ ok: issues.length === 0, force, remote_records: remoteTotal, local_records: localTotal, remote_capabilities: remoteCaps, local_capabilities: localCaps, issues: issues.slice(0, 30) }));
NODE
)
  GUARD_OK=$(echo "$GUARD" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s).ok?"1":"0")}catch(e){console.log("0")}})')
  echo "guard=$GUARD"
  if [ "$GUARD_OK" != "1" ] && [ "$FORCE" != "1" ]; then echo "ABORT: remote archive has records not in local manifest; review and use --force to override"; rm -rf "$TMP"; exit 54; fi
  BACKUP="$REMOTE_DIR-data-backup-$TS"
  cp -a "$REMOTE_DIR/data" "$BACKUP" || { rm -rf "$TMP"; exit 55; }
  echo "data_backup=$BACKUP size=$(du -sh "$BACKUP" | cut -f1)"
else
  echo "[2/5] no existing remote data (fresh data sync)"
fi
echo "[3/5] stop API/admin + overlay archive files (remote admin_audit.jsonl / aggregation_log.jsonl preserved)"
systemctl stop academic-research-api 2>/dev/null || true
systemctl stop academic-research-admin 2>/dev/null || true
mkdir -p "$REMOTE_DIR/data" || exit 56
cp -a "$TMP/." "$REMOTE_DIR/data/" || { echo "copy failed; restarting services"; systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; exit 57; }
rm -rf "$TMP"
echo "data_manifest_sha=$(sha256sum "$REMOTE_DIR/data/manifest.json" | awk '{print $1}')"
echo "[4/5] archive check + read model rebuild/verify"
node tools/academic_data_ops.js check --json > /tmp/academic-datasync-check-$TS.json 2>/dev/null || { echo "check failed"; node tools/academic_data_ops.js check 2>&1 | tail -5; systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; exit 58; }
node -e 'const fs=require("fs");const j=JSON.parse(fs.readFileSync("/tmp/academic-datasync-check-"+"${ts}"+".json","utf8").replace(/^\\uFEFF/,"").trim());console.log(JSON.stringify({check:j.ok,errors:j.archive.errors.length,records:j.archive.summary.parsed_records,capabilities:j.archive.summary.capabilities,files:j.archive.summary.files,legacy:j.archive.summary.legacy_records,v2:j.archive.summary.schema_v2_records}));if(!j.ok)process.exit(1)' || { systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; exit 58; }
node tools/read_model.js build --json > /tmp/academic-datasync-model-$TS.json || { echo "read model build failed"; tail -20 /tmp/academic-datasync-model-$TS.json; systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; exit 59; }
node -e 'const fs=require("fs");const j=JSON.parse(fs.readFileSync("/tmp/academic-datasync-model-"+"${ts}"+".json","utf8").replace(/^\\uFEFF/,"").trim());console.log(JSON.stringify({read_model_action:j.action,file:j.model.file,rows:j.model.rows,version:j.model.version,engine:j.model.engine,reused:j.model.reused}));' || exit 59
node tools/read_model.js verify | tail -1 || { systemctl start academic-research-api 2>/dev/null || true; systemctl start academic-research-admin 2>/dev/null || true; exit 60; }
echo "[5/5] restart services + smoke"
systemctl start academic-research-api || exit 61
systemctl start academic-research-admin || exit 62
sleep 3
echo "api_service=$(systemctl is-active academic-research-api) admin_service=$(systemctl is-active academic-research-admin)"
echo "api_local_health=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/api/v1/health) admin_local_health=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8766/api/health)"
echo "api_public_health=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-api/api/v1/health) admin_public_html=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-admin/)"
echo "api_public_metrics_no_key=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-api/api/v1/metrics) admin_public_api_no_cookie=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-admin/api/overview)"
node deploy/prod_smoke.js > /tmp/academic-datasync-smoke-$TS.json || { echo "prod_smoke failed"; cat /tmp/academic-datasync-smoke-$TS.json; exit 63; }
echo "api_smoke_ok=$(cat /tmp/academic-datasync-smoke-$TS.json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s.replace(/^\\uFEFF/,"").trim()).ok===true?"true":"false")}catch(e){console.log("false")}})')"
node deploy/prod_admin_smoke.js > /tmp/academic-datasync-admin-$TS.json || { echo "prod_admin_smoke failed"; cat /tmp/academic-datasync-admin-$TS.json; exit 64; }
echo "admin_smoke_ok=$(cat /tmp/academic-datasync-admin-$TS.json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log(JSON.parse(s.replace(/^\\uFEFF/,"").trim()).ok===true?"true":"false")}catch(e){console.log("false")}})')"
echo "data_backup=$BACKUP"
echo "ACADEMIC_DATASYNC_OK"
`;
  const remote = sshScript(host, user, script, { timeoutMs: 300000 });
  const stdout = remote.stdout || "";
  return {
    ok: remote.status === 0 && stdout.includes("ACADEMIC_DATASYNC_OK"),
    host, remote_dir: remoteDir, bundle: path.basename(bundlePath), local_archive_files: entries.length - 1,
    bundle_sha256: bundleSha, local_manifest_sha256: localManifestSha, local_records: coverage.records,
    data_backup: (stdout.match(/data_backup=(.*)/) || [])[1] || null,
    remote_exit: remote.status, stdout_tail: stdout.slice(-5000), stderr_tail: String(remote.stderr || "").slice(-2000),
  };
}

function status(opts) {
  const host = opts.host || DEFAULTS.host, user = opts.user || DEFAULTS.user;
  const script = `echo "host=$(hostname) date=$(date -Is)"
echo "service=$(systemctl is-active academic-research-api 2>/dev/null) enabled=$(systemctl is-enabled academic-research-api 2>/dev/null)"
echo "main_pid=$(systemctl show -p MainPID --value academic-research-api 2>/dev/null)"
echo "local_health=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/api/v1/health)"
echo "public_health=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-api/api/v1/health)"
echo "public_metrics_no_key=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-api/api/v1/metrics)"
  echo "nginx_route=$(grep -c 'location /academic-api/' /etc/nginx/conf.d/nginx-dashboard.conf 2>/dev/null)"
  echo "admin_service=$(systemctl is-active academic-research-admin 2>/dev/null) admin_enabled=$(systemctl is-enabled academic-research-admin 2>/dev/null)"
  echo "admin_health=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8766/api/health)"
  echo "nginx_admin_route=$(grep -c 'location /academic-admin/' /etc/nginx/conf.d/nginx-dashboard.conf 2>/dev/null)"
  echo "public_admin_html=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-admin/)"
  echo "public_admin_api_no_cookie=$(curl -s -o /dev/null -w '%{http_code}' --resolve lifanjie.cn:443:127.0.0.1 https://lifanjie.cn/academic-admin/api/overview)"
  echo "admin_env_perm=$(stat -c '%a' /etc/academic-research/admin.env 2>/dev/null)"
if [ -d /opt/academic-research ]; then
  cd /opt/academic-research || exit 1
  echo "dir_size=$(du -sh . | cut -f1) data_size=$(du -sh data 2>/dev/null | cut -f1)"
  echo "readmodel=$(node tools/read_model.js status --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s.replace(/^\\uFEFF/,"").trim());console.log(JSON.stringify({fresh:j.fresh,version:j.model&&j.model.version,file:j.model&&j.model.file,rows:j.model&&j.model.rows,engine:j.engine_available}))}catch(e){console.log("parse_error")}})')"
  echo "cache=$(node tools/cache_gc.js status --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s.replace(/^\\uFEFF/,"").trim());console.log(JSON.stringify({realtime_files:j.realtime.files,realtime_bytes:j.realtime.bytes,realtime_expired:j.realtime.expired_files,provider_files:j.provider.files}))}catch(e){console.log("parse_error")}})')"
  echo "python=$(/opt/academic-research-venv/bin/python -c 'import sys,akshare,baostock;print(sys.version.split()[0], \"akshare\", akshare.__version__, \"baostock\", getattr(baostock,\"__version__\",\"?\"))' 2>&1 | tail -1)"
  echo "python_env_in_unit=$(systemctl cat academic-research-api 2>/dev/null | grep -cE 'AKSHARE_PYTHON|BAOSTOCK_PYTHON')"
  echo "duckdb=$(node -e 'try{console.log(require(\"@duckdb/node-api/package.json\").version, require(\"@duckdb/node-api\").DuckDBInstance?\"native-ok\":\"native-missing\")}catch(e){console.log(\"missing\")}' 2>/dev/null)"
  echo "backups=$(ls -d /opt/academic-research-backup-* 2>/dev/null | tail -3 | tr '\\n' ',')"
fi
echo "mem=$(free -m | sed -n 2p)"
echo "disk=$(df -h /opt | tail -1)"`;
  const r = sshScript(host, user, script, { timeoutMs: 120000 });
  return { ok: r.status === 0, stdout: r.stdout, stderr: r.stderr };
}

function rollback(opts) {
  const host = opts.host || DEFAULTS.host, user = opts.user || DEFAULTS.user;
  const remoteDir = opts.remoteDir || DEFAULTS.remoteDir;
  const ts = timestamp();
  const script = `REMOTE_DIR="${remoteDir}"
SERVICE="${DEFAULTS.service}"
TS="${ts}"
BACKUP="${opts.backup || ""}"
if [ -z "$BACKUP" ]; then
  BACKUP=$(ls -dt /opt/academic-research-backup-* 2>/dev/null | head -1)
fi
if [ -z "$BACKUP" ] || [ ! -d "$BACKUP" ]; then echo "no backup found"; exit 31; fi
echo "rollback_to=$BACKUP"
systemctl stop "$SERVICE" 2>/dev/null || true
FAILED="$REMOTE_DIR-failed-$TS"
if [ -d "$REMOTE_DIR" ]; then mv "$REMOTE_DIR" "$FAILED" || exit 32; fi
cp -a "$BACKUP" "$REMOTE_DIR" || { echo "copy backup failed"; [ -d "$FAILED" ] && mv "$FAILED" "$REMOTE_DIR"; exit 33; }
cd "$REMOTE_DIR" || exit 34
export PATH="/usr/local/bin:$PATH"
systemctl restart "$SERVICE" || exit 35
sleep 3
echo "service=$(systemctl is-active $SERVICE)"
echo "health=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/api/v1/health)"
echo "ROLLBACK_OK"
`;
  const r = sshScript(host, user, script, { timeoutMs: 180000 });
  return { ok: r.status === 0 && (r.stdout || "").includes("ROLLBACK_OK"), stdout: r.stdout, stderr: r.stderr };
}

function printHelp() {
  console.log([
    "用法：node tools/release.js <build|verify|deploy|status|rollback|verify-data|sync-data> [选项]",
    "  build   [--out-dir releases] [--data-dir data] [--no-keys] [--allow-dirty]",
    "  verify  [bundle]",
    "  deploy  [--bundle path] [--sync-data] [--allow-dirty] [--skip-tests] [--host h] [--user u] [--remote-dir d]",
    "  status  [--host h] [--user u]",
    "  rollback [--backup dir] [--host h] [--user u]",
    "  verify-data [--host h] [--user u] [--data-dir data] [--json]",
    "  sync-data [--force] [--host h] [--user u] [--data-dir data] [--out-dir releases]",
  ].join("\n"));
}

function main(argv) {
  const args = parseArgs(argv || []);
  if (args.help) { printHelp(); return 0; }
  let result;
  if (args.cmd === "build") result = buildRelease(args);
  else if (args.cmd === "verify") result = verifyBundle(args);
  else if (args.cmd === "deploy") result = deploy(args);
  else if (args.cmd === "status") result = status(args);
  else if (args.cmd === "rollback") result = rollback(args);
  else if (args.cmd === "verify-data") result = verifyData(args);
  else if (args.cmd === "sync-data") result = syncData(args);
  else throw new Error(`未知子命令：${args.cmd}`);
  if (args.json || ["build", "verify", "deploy", "rollback", "verify-data", "sync-data"].includes(args.cmd)) console.log(JSON.stringify(result, null, 2));
  else if (typeof result.stdout === "string") console.log(result.stdout);
  if (["verify", "deploy", "rollback", "verify-data", "sync-data"].includes(args.cmd)) return result.ok ? 0 : 1;
  return 0;
}

if (require.main === module) {
  try {
    const code = main(process.argv.slice(2));
    if (code) process.exitCode = code;
  } catch (err) {
    console.error(err && err.message ? err.message : String(err));
    process.exitCode = 1;
  }
}

module.exports = { buildRelease, verifyBundle, deploy, status, rollback, verifyData, syncData, localArchiveEntries, DEFAULTS };
