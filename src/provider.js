"use strict";

/**
 * DataProvider 基类（阶段一：仅接口与合成/合法数据实现）。
 *
 * 合规门禁（由 ProviderService 强制）：
 * - authorization = "synthetic"      合成样例数据，不访问外部网络；
 * - authorization = "open-licensed"  条款明确允许学术/个人研究用途的开放许可数据（必须提供 authorizationRef）；
 * 其他值（如 "none" / "unauthorized" / 空）一律禁止注册到服务。
 */

class ProviderError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = "ProviderError";
    this.code = code || "PROVIDER_ERROR";
    this.details = details || {};
  }
}

class DataProvider {
  /**
   * @param {{name: string, authorization: string, authorizationRef?: string}} opts
   */
  constructor(opts) {
    if (!opts || !opts.name) throw new Error("DataProvider requires a name");
    this.name = opts.name;
    this.authorization = opts.authorization || "none";
    this.authorizationRef = opts.authorizationRef || "";
  }

  /** @returns {string[]} 此 provider 支持的能力列表 */
  capabilities() {
    return [];
  }

  /**
   * 统一取数入口。
   * @param {string} capability 例如 "quote" / "kline" / "hot" / "finance" / "sector" / "fundFlow" / "news" / "macro"
   * @param {object} params
   * @returns {Promise<{data: any, source?: string, meta?: object}>}
   */
  async fetch(capability, params) { // eslint-disable-line no-unused-vars
    throw new ProviderError("NOT_IMPLEMENTED", "provider 未实现 fetch");
  }

  async quote(params) { return this.fetch("quote", params); }
  async kline(params) { return this.fetch("kline", params); }
  async hot(params) { return this.fetch("hot", params); }
  async finance(params) { return this.fetch("finance", params); }
  async sector(params) { return this.fetch("sector", params); }
  async fundFlow(params) { return this.fetch("fundFlow", params); }
  async lhb(params) { return this.fetch("lhb", params); }
  async news(params) { return this.fetch("news", params); }
  async macro(params) { return this.fetch("macro", params); }
}

module.exports = { DataProvider, ProviderError };
