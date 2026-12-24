"use strict";

/**
 * 统一外部服务访问密钥 + 多用户归属（8766 后台只读接口 + 8787 数据 API REST/MCP 共用）。
 *
 * 数据模型（logs/api_keys.json，version 2）：
 *   users: [{ id: "usr_...", name, note, created_at, revoked_at }]
 *   keys:  [{ id: "key_...", label, prefix, hash(sha256), user_id, order_id, plan, created_at, last_used_at, use_count, revoked_at }]
 *
 * - 多用户：每个用户可分配多把 key；撤销用户会让其所有 key 立即失效；撤销单个 key 不影响同用户其它 key。
 * - 生成：afk_ + 24 字节随机数（base64url），明文只在生成响应里返回一次；
 * - 存储：只保存 SHA-256 哈希与前缀；默认 <project>/logs/api_keys.json（运行时状态，gitignore）；
 * - 兼容旧数据：v1 文件没有 users / user_id，旧 key 自动归属内置「默认用户」（usr_default），不修改旧文件除非发生写入；
 * - 校验：逐条 timingSafeEqual 比较哈希，并检查归属用户是否已撤销；撤销后其它进程/worker 按文件 stamp 自动刷新；
 * - 多进程：create/revoke/createUser/revokeUser/使用计数落盘在文件锁（<file>.lock 目录，mkdir 原子）内做
 *   「重新读取 → 修改 → 原子写」；使用计数以增量合并，多进程不丢计数、不覆盖撤销状态；
 * - 该模块不写归档、不写日志，也不保存任何明文密钥。
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const net = require("net");
const { getKeyPlan } = require("./key_plans.js");

const KEY_PREFIX = "afk_";
const RANDOM_BYTES = 24;
const PREFIX_LEN = 12;
const MAX_KEYS = 200;
const MAX_USERS = 500;
const LABEL_MAX = 60;
const USER_NAME_MAX = 40;
const USER_NOTE_MAX = 120;
const MAX_ALLOWED_IPS = 50;
const DEFAULT_USER_ID = "usr_default";
const DEFAULT_USER_NAME = "默认用户";
const DEFAULT_USER_NOTE = "未指定归属的密钥（兼容旧数据）";
const TOUCH_PERSIST_INTERVAL_MS = 30 * 1000;
const LOCK_RETRY_MS = 10;
const LOCK_TIMEOUT_MS = 3000;
const LOCK_STALE_MS = 15000;

function sha256Hex(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function cleanText(raw, maxLen) {
  let s = typeof raw === "string" ? raw.trim() : "";
  s = s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (s.length > maxLen) s = s.slice(0, maxLen);
  return s;
}

function sanitizeLabel(raw) {
  const s = cleanText(raw, LABEL_MAX);
  return s || "未命名服务";
}

function sanitizeUserName(raw) {
  return cleanText(raw, USER_NAME_MAX);
}

function sanitizeNote(raw) {
  return cleanText(raw, USER_NOTE_MAX);
}

function normalizeAllowedIps(raw) {
  if (raw === undefined || raw === null || raw === "") return [];
  const values = Array.isArray(raw) ? raw : String(raw).split(/[\s,]+/);
  const out = [];
  for (const value of values) {
    const ip = String(value || "").trim();
    if (!ip) continue;
    if (!net.isIP(ip)) throw new Error(`IP 地址不合法：${ip}`);
    if (!out.includes(ip)) out.push(ip);
  }
  if (out.length > MAX_ALLOWED_IPS) throw new Error(`IP 白名单最多 ${MAX_ALLOWED_IPS} 个地址`);
  return out;
}

function sleepMs(ms) {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch (err) {
    const end = Date.now() + ms;
    while (Date.now() < end) { /* busy wait fallback */ }
  }
}

function publicItem(k, pending, uid, userName) {
  const extra = pending || { count: 0, last: null };
  let lastUsed = k.last_used_at || null;
  if (extra.last && (!lastUsed || extra.last > lastUsed)) lastUsed = extra.last;
  const effectiveUid = uid || k.user_id || DEFAULT_USER_ID;
  return {
    id: k.id,
    label: k.label,
    prefix: k.prefix,
    user_id: effectiveUid,
    user_name: userName || (effectiveUid === DEFAULT_USER_ID ? DEFAULT_USER_NAME : effectiveUid),
    created_at: k.created_at,
    last_used_at: lastUsed,
    use_count: (k.use_count || 0) + (extra.count || 0),
    revoked_at: k.revoked_at || null,
    status: k.revoked_at ? "revoked" : "active",
    allowed_ips: Array.isArray(k.allowed_ips) ? k.allowed_ips.slice() : [],
    plan: k.plan || "free",
    quota_total: k.quota_total === null ? null : (Number.isFinite(k.quota_total) ? k.quota_total : null),
    daily_limit: Number.isFinite(k.daily_limit) ? k.daily_limit : null,
    rate_limit_per_minute: Number.isFinite(k.rate_limit_per_minute) ? k.rate_limit_per_minute : null,
    expires_at: k.expires_at || null,
    order_id: k.order_id || null,
  };
}

function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    note: u.note || "",
    created_at: u.created_at || null,
    revoked_at: u.revoked_at || null,
    status: u.revoked_at ? "revoked" : "active",
  };
}

class ApiKeyStore {
  constructor(filePath) {
    if (!filePath) throw new Error("ApiKeyStore 需要 keys 文件路径");
    this.filePath = path.resolve(String(filePath));
    this.keys = [];
    this.users = [];
    this.loaded = false;
    this.stamp = null;
    this.error = null;
    this.pendingUsage = new Map();
    this._dirty = false;
    this._timer = null;
  }

  _fileStamp() {
    try {
      const st = fs.statSync(this.filePath, { bigint: true });
      return `${st.mtimeNs}:${st.size}`;
    } catch (err) {
      return "missing";
    }
  }

  /** 从磁盘重新加载（force=true 时忽略 stamp）。只读、不加锁（写入是原子 rename）。 */
  _refresh(force) {
    const stamp = this._fileStamp();
    if (!force && this.loaded && stamp === this.stamp) return;
    this.loaded = true;
    this.stamp = stamp;
    this.error = null;
    if (stamp === "missing") {
      this.keys = [];
      this.users = [];
      return;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.keys)) {
        throw new Error("结构不合法：缺少 keys 数组");
      }
      this.users = (Array.isArray(parsed.users) ? parsed.users : [])
        .filter((u) => u && typeof u === "object" && typeof u.id === "string" && u.id && typeof u.name === "string")
        .map((u) => ({
          id: u.id,
          name: u.name,
          note: typeof u.note === "string" ? u.note : "",
          created_at: u.created_at || null,
          revoked_at: u.revoked_at || null,
        }));
      this.keys = parsed.keys.filter((k) => k && typeof k === "object" && typeof k.hash === "string" && typeof k.id === "string")
        .map((k) => ({
          id: k.id,
          label: typeof k.label === "string" ? k.label : "未命名服务",
          prefix: typeof k.prefix === "string" ? k.prefix : "",
          hash: k.hash,
          user_id: typeof k.user_id === "string" && k.user_id ? k.user_id : null,
          created_at: k.created_at || null,
          last_used_at: k.last_used_at || null,
          use_count: Number.isFinite(k.use_count) ? k.use_count : 0,
          revoked_at: k.revoked_at || null,
          allowed_ips: normalizeAllowedIps(k.allowed_ips || []),
          plan: typeof k.plan === "string" ? k.plan : "free",
          quota_total: k.quota_total === null ? null : (Number.isFinite(k.quota_total) ? k.quota_total : null),
          daily_limit: Number.isFinite(k.daily_limit) ? k.daily_limit : null,
          rate_limit_per_minute: Number.isFinite(k.rate_limit_per_minute) ? k.rate_limit_per_minute : null,
          expires_at: k.expires_at || null,
          order_id: typeof k.order_id === "string" && k.order_id ? k.order_id : null,
        }));
    } catch (err) {
      // fail-closed：密钥文件损坏时不接受任何 key，管理操作显式报错，不静默重建文件。
      this.keys = [];
      this.users = [];
      this.error = `API 密钥文件无法解析（fail-closed）：${err && err.message ? err.message : String(err)}`;
    }
  }

  _effectiveUserId(k) {
    return (k && k.user_id) || DEFAULT_USER_ID;
  }

  _userName(uid) {
    if (uid === DEFAULT_USER_ID) {
      const u = this.users.find((x) => x.id === uid);
      return u && u.name ? u.name : DEFAULT_USER_NAME;
    }
    const u = this.users.find((x) => x.id === uid);
    return u ? u.name : "(未知用户)";
  }

  _ensureDefaultUser(nowIso) {
    let user = this.users.find((u) => u.id === DEFAULT_USER_ID);
    if (!user) {
      user = { id: DEFAULT_USER_ID, name: DEFAULT_USER_NAME, note: DEFAULT_USER_NOTE, created_at: nowIso, revoked_at: null };
      this.users.push(user);
    }
    return user;
  }

  _lockPath() { return this.filePath + ".lock"; }

  /** 进程间文件锁：mkdir 原子创建目录；持锁时间很短；超时/陈旧锁有保护。 */
  _withLock(fn) {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const lockPath = this._lockPath();
    const started = Date.now();
    let acquired = false;
    while (!acquired) {
      try {
        fs.mkdirSync(lockPath);
        acquired = true;
      } catch (err) {
        if (!err || err.code !== "EEXIST") throw err;
        try {
          const st = fs.statSync(lockPath);
          if (Date.now() - st.mtimeMs > LOCK_STALE_MS) {
            try { fs.rmdirSync(lockPath); } catch (e) { /* another process cleaned it */ }
            continue;
          }
        } catch (e) { continue; /* lock disappeared; retry immediately */ }
        if (Date.now() - started > LOCK_TIMEOUT_MS) {
          throw new Error("API 密钥存储正被其他进程占用，请稍后重试");
        }
        sleepMs(LOCK_RETRY_MS);
      }
    }
    try {
      return fn();
    } finally {
      try { fs.rmdirSync(lockPath); } catch (err) { /* ignore */ }
    }
  }

  _writeFile() {
    // 兼容迁移：写入前把旧版没有 user_id 的 key 归入默认用户，并确保默认用户记录存在（v1 → v2）。
    for (const k of this.keys) {
      if (!k.user_id) k.user_id = DEFAULT_USER_ID;
    }
    if (this.keys.some((k) => k.user_id === DEFAULT_USER_ID) && !this.users.some((u) => u.id === DEFAULT_USER_ID)) {
      this.users.push({ id: DEFAULT_USER_ID, name: DEFAULT_USER_NAME, note: DEFAULT_USER_NOTE, created_at: new Date().toISOString(), revoked_at: null });
    }
    const tmp = `${this.filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    const payload = { version: 2, updated_at: new Date().toISOString(), users: this.users, keys: this.keys };
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
    this.stamp = this._fileStamp();
    this.error = null;
  }

  _scheduleUsagePersist() {
    this._dirty = true;
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush();
    }, TOUCH_PERSIST_INTERVAL_MS);
    if (typeof this._timer.unref === "function") this._timer.unref();
  }

  /** 立即把待保存的使用增量合并进磁盘文件（测试/优雅关闭用）；合并不会覆盖其它进程的撤销/新增。 */
  flush() {
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    if (!this._dirty && this.pendingUsage.size === 0) return;
    if (this.error) return; // fail-closed: do not write over a corrupt store
    try {
      this._withLock(() => {
        this._refresh(true);
        if (this.error) return;
        if (!this.keys.length) { this.pendingUsage.clear(); this._dirty = false; return; }
        let changed = false;
        for (const [id, delta] of this.pendingUsage) {
          const k = this.keys.find((x) => x.id === id);
          if (!k) continue;
          k.use_count = (k.use_count || 0) + (delta.count || 0);
          if (delta.last && (!k.last_used_at || delta.last > k.last_used_at)) k.last_used_at = delta.last;
          changed = true;
        }
        if (changed) this._writeFile();
        this.pendingUsage.clear();
        this._dirty = false;
      });
    } catch (err) {
      console.error("[api-keys] 使用记录写入失败：", err && err.message ? err.message : String(err));
    }
  }

  /** 列出全部 key（含 user_id/user_name；不含明文与哈希）。 */
  list() {
    this._refresh();
    if (this.error) throw new Error(this.error);
    return this.keys.map((k) => {
      const uid = this._effectiveUserId(k);
      return publicItem(k, this.pendingUsage.get(k.id), uid, this._userName(uid));
    });
  }

  /**
   * 按用户汇总（始终包含内置「默认用户」；若还没有真实用户记录则为虚拟展示项）。
   * 返回 {id,name,note,created_at,revoked_at,status,key_count,active_key_count,revoked_key_count,use_count,last_used_at}
   */
  listUsers() {
    this._refresh();
    if (this.error) throw new Error(this.error);
    const users = this.users.map((u) => ({ ...u }));
    if (!users.some((u) => u.id === DEFAULT_USER_ID)) {
      users.push({ id: DEFAULT_USER_ID, name: DEFAULT_USER_NAME, note: DEFAULT_USER_NOTE, created_at: null, revoked_at: null });
    }
    const stats = new Map();
    for (const k of this.keys) {
      const uid = this._effectiveUserId(k);
      let s = stats.get(uid);
      if (!s) { s = { key_count: 0, active_key_count: 0, revoked_key_count: 0, use_count: 0, last_used_at: null }; stats.set(uid, s); }
      const item = publicItem(k, this.pendingUsage.get(k.id), uid, this._userName(uid));
      s.key_count += 1;
      if (item.revoked_at) s.revoked_key_count += 1; else s.active_key_count += 1;
      s.use_count += item.use_count;
      if (item.last_used_at && (!s.last_used_at || item.last_used_at > s.last_used_at)) s.last_used_at = item.last_used_at;
    }
    return users.map((u) => {
      const s = stats.get(u.id) || { key_count: 0, active_key_count: 0, revoked_key_count: 0, use_count: 0, last_used_at: null };
      return { ...publicUser(u), ...s };
    });
  }

  /** 新建用户（调用方/团队主体）。名称必填且唯一（不区分大小写）；「默认用户」为保留名称。 */
  createUser(name, note) {
    return this._withLock(() => {
      this._refresh(true);
      if (this.error) throw new Error(this.error);
      const cleanName = sanitizeUserName(name);
      if (!cleanName) throw new Error("用户名称不能为空");
      if (cleanName === DEFAULT_USER_NAME) throw new Error("用户名称「默认用户」为保留名称");
      if (this.users.some((u) => u.name.toLowerCase() === cleanName.toLowerCase())) {
        throw new Error(`用户名称已存在：${cleanName}`);
      }
      if (this.users.length >= MAX_USERS) throw new Error(`用户数量已达上限（${MAX_USERS}）`);
      const user = {
        id: "usr_" + crypto.randomBytes(6).toString("hex"),
        name: cleanName,
        note: sanitizeNote(note),
        created_at: new Date().toISOString(),
        revoked_at: null,
      };
      this.users.push(user);
      this._writeFile();
      return publicUser(user);
    });
  }

  /**
   * 撤销用户：标记用户 revoked_at，并同时撤销其名下所有仍有效的 key。
   * 返回 { user, revoked_keys }；用户不存在返回 null；重复撤销幂等（保留原 revoked_at）。
   */
  revokeUser(id) {
    return this._withLock(() => {
      this._refresh(true);
      if (this.error) throw new Error(this.error);
      const uid = typeof id === "string" ? id.trim() : "";
      if (!uid) return null;
      const now = new Date().toISOString();
      let user = this.users.find((u) => u.id === uid);
      if (!user) {
        if (uid !== DEFAULT_USER_ID) return null;
        user = this._ensureDefaultUser(now);
      }
      let changed = false;
      if (!user.revoked_at) { user.revoked_at = now; changed = true; }
      let revokedKeys = 0;
      for (const k of this.keys) {
        if (this._effectiveUserId(k) === uid && !k.revoked_at) {
          k.revoked_at = user.revoked_at;
          revokedKeys += 1;
          changed = true;
        }
      }
      if (changed) this._writeFile();
      return { user: publicUser(user), revoked_keys: revokedKeys };
    });
  }

  /**
   * 生成 key。userId 省略/为空 → 归属「默认用户」（兼容旧调用）；指定 userId 必须是存在且未撤销的用户。
   */
  create(rawLabel, userId, allowedIps, options) {
    return this._withLock(() => {
      this._refresh(true);
      if (this.error) throw new Error(this.error);
      const now = new Date().toISOString();
      let uid = typeof userId === "string" ? userId.trim() : "";
      if (!uid) uid = DEFAULT_USER_ID;
      let user = this.users.find((u) => u.id === uid);
      if (!user) {
        if (uid === DEFAULT_USER_ID) user = this._ensureDefaultUser(now);
        else throw new Error(`指定的用户不存在：${uid}`);
      }
      if (user.revoked_at) throw new Error(`指定的用户已撤销：${user.name}`);
      const opts = options && typeof options === "object" ? options : {};
      const plan = getKeyPlan(opts.plan || "free");
      const active = this.keys.filter((k) => !k.revoked_at).length;
      if (active >= MAX_KEYS) throw new Error(`活动密钥数量已达上限（${MAX_KEYS}），请先撤销不再使用的密钥`);
      const raw = KEY_PREFIX + crypto.randomBytes(RANDOM_BYTES).toString("base64url");
      const record = {
        id: "key_" + crypto.randomBytes(6).toString("hex"),
        label: sanitizeLabel(rawLabel),
        prefix: raw.slice(0, PREFIX_LEN),
        hash: sha256Hex(raw),
        user_id: uid,
        created_at: now,
        last_used_at: null,
        use_count: 0,
        revoked_at: null,
        allowed_ips: normalizeAllowedIps(allowedIps),
        plan: plan.id,
        quota_total: opts.quota_total === undefined ? plan.quota_total : opts.quota_total,
        daily_limit: opts.daily_limit === undefined ? plan.daily_limit : Number(opts.daily_limit),
        rate_limit_per_minute: opts.rate_limit_per_minute === undefined ? plan.rate_limit_per_minute : Number(opts.rate_limit_per_minute),
        expires_at: opts.expires_at || (plan.subscription_days ? new Date(Date.now() + plan.subscription_days * 86400000).toISOString() : null),
        order_id: typeof opts.order_id === "string" && opts.order_id.trim() ? opts.order_id.trim() : null,
      };
      this.keys.push(record);
      this._writeFile();
      return { key: raw, item: publicItem(record, null, uid, user.name) };
    });
  }

  revoke(id) {
    return this._withLock(() => {
      this._refresh(true);
      if (this.error) throw new Error(this.error);
      const record = this.keys.find((k) => k.id === id);
      if (!record) return null;
      if (!record.revoked_at) {
        record.revoked_at = new Date().toISOString();
        this._writeFile();
      }
      const uid = this._effectiveUserId(record);
      return publicItem(record, this.pendingUsage.get(record.id), uid, this._userName(uid));
    });
  }

  /** 校验明文 key，并在配置白名单时校验调用 IP。 */
  authenticate(presented, remoteIp) {
    if (typeof presented !== "string") return null;
    const raw = presented.trim();
    if (raw.length < 20 || raw.length > 200 || !raw.startsWith(KEY_PREFIX)) return null;
    try { this._refresh(); } catch (err) { return null; }
    if (this.error) return null;
    const candidate = crypto.createHash("sha256").update(raw).digest();
    let matched = null;
    for (const k of this.keys) {
      if (k.revoked_at) continue;
      let stored;
      try { stored = Buffer.from(k.hash, "hex"); } catch (err) { continue; }
      if (stored.length !== candidate.length) continue;
      if (crypto.timingSafeEqual(candidate, stored)) matched = k;
    }
    if (!matched) return null;
    const uid = this._effectiveUserId(matched);
    const owner = this.users.find((u) => u.id === uid);
    if (owner && owner.revoked_at) return null; // 防御：用户已撤销则其 key 一律拒绝
    if (uid !== DEFAULT_USER_ID && !owner) return null;
    if (matched.expires_at && Date.parse(matched.expires_at) <= Date.now()) return null;
    const pendingCount = (this.pendingUsage.get(matched.id) || { count: 0 }).count;
    if (matched.quota_total !== null && Number.isFinite(matched.quota_total) && (matched.use_count || 0) + pendingCount >= matched.quota_total) return null;
    const now = new Date().toISOString();
    const cur = this.pendingUsage.get(matched.id) || { count: 0, last: null };
    cur.count += 1;
    if (!cur.last || now > cur.last) cur.last = now;
    this.pendingUsage.set(matched.id, cur);
    this._scheduleUsagePersist();
    const allowedIps = Array.isArray(matched.allowed_ips) ? matched.allowed_ips : [];
    return {
      id: matched.id, label: matched.label, prefix: matched.prefix, user_id: uid,
      user_name: owner ? owner.name : DEFAULT_USER_NAME,
      ip_allowed: !allowedIps.length || (typeof remoteIp === "string" && allowedIps.includes(remoteIp)),
      allowed_ips: allowedIps.slice(),
      plan: matched.plan || "free",
      quota_total: matched.quota_total,
      daily_limit: matched.daily_limit,
      rate_limit_per_minute: matched.rate_limit_per_minute,
      expires_at: matched.expires_at || null,
    };
  }

  setAllowedIps(id, allowedIps) {
    return this._withLock(() => {
      this._refresh(true);
      if (this.error) throw new Error(this.error);
      const record = this.keys.find((k) => k.id === id);
      if (!record) return null;
      record.allowed_ips = normalizeAllowedIps(allowedIps);
      this._writeFile();
      const uid = this._effectiveUserId(record);
      return publicItem(record, this.pendingUsage.get(record.id), uid, this._userName(uid));
    });
  }
}

module.exports = {
  ApiKeyStore, KEY_PREFIX, MAX_KEYS, MAX_USERS, sanitizeLabel, sanitizeUserName, sanitizeNote,
  LOCK_TIMEOUT_MS, LOCK_STALE_MS, DEFAULT_USER_ID, DEFAULT_USER_NAME, DEFAULT_USER_NOTE, MAX_ALLOWED_IPS,
};
