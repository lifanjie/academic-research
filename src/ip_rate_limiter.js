"use strict";

/**
 * 进程内按客户端 IP 的滑动窗口限流器。
 *
 * 采用固定大小的时间戳队列，不依赖外部服务。limit=600 表示任意连续 60 秒最多
 * 600 次请求。窗口过期记录在请求时回收，空闲 IP 不会无限占用内存。
 */
class IpRateLimiter {
  constructor(options) {
    const opts = options || {};
    this.limit = Number.isInteger(opts.limit) ? Math.max(0, opts.limit) : 600;
    this.windowMs = Number.isInteger(opts.windowMs) && opts.windowMs > 0 ? opts.windowMs : 60000;
    this.maxIps = Number.isInteger(opts.maxIps) && opts.maxIps > 0 ? opts.maxIps : 10000;
    this.now = opts.now || (() => Date.now());
    this.entries = new Map();
    this.allowedTotal = 0;
    this.limitedTotal = 0;
  }

  check(ip) {
    if (this.limit <= 0) { this.allowedTotal += 1; return { allowed: true, limited: false }; }
    const key = String(ip || "unknown");
    const now = this.now();
    let timestamps = this.entries.get(key);
    if (!timestamps) {
      timestamps = [];
      this.entries.set(key, timestamps);
    }
    const cutoff = now - this.windowMs;
    let first = 0;
    while (first < timestamps.length && timestamps[first] <= cutoff) first += 1;
    if (first > 0) timestamps.splice(0, first);
    if (timestamps.length >= this.limit) {
      this.limitedTotal += 1;
      const resetAt = timestamps[0] + this.windowMs;
      return {
        allowed: false, limited: true, limit: this.limit, remaining: 0,
        resetAt, retryAfterMs: Math.max(1, resetAt - now),
      };
    }
    timestamps.push(now);
    this._trimEntries(now);
    this.allowedTotal += 1;
    return {
      allowed: true, limited: true, limit: this.limit,
      remaining: Math.max(0, this.limit - timestamps.length),
      resetAt: timestamps[0] + this.windowMs,
      retryAfterMs: 0,
    };
  }

  _trimEntries(now) {
    if (this.entries.size <= this.maxIps) return;
    const cutoff = now - this.windowMs;
    for (const [ip, timestamps] of this.entries) {
      if (!timestamps.length || timestamps[timestamps.length - 1] <= cutoff) this.entries.delete(ip);
      if (this.entries.size <= this.maxIps) break;
    }
    // 如果所有 IP 都活跃，删除最早更新的一小部分，避免攻击者用随机 IP 撑爆内存。
    while (this.entries.size > this.maxIps) this.entries.delete(this.entries.keys().next().value);
  }

  size() { return this.entries.size; }

  /** 观测计数（供 /api/v1/metrics）：已跟踪 IP 数、放行与拒绝次数。 */
  stats() { return { tracked_ips: this.entries.size, allowed_total: this.allowedTotal, limited_total: this.limitedTotal }; }
}

module.exports = { IpRateLimiter };
