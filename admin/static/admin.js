/* academic-research 管理后台前端（无会员管理） */
(function () {
  "use strict";
  var csrf = "";
  var toastTimer = null;
  var catalogCache = null;
  var docsCache = null;
  var docsState = { tab: "http" };
  var currentTab = "overview";
  var TAB_NAMES = ["overview", "catalog", "archive", "quality", "docs", "billing", "sources", "logs"];
  var archiveState = { capability: "", source: "", status: "", q: "", offset: 0, limit: 50, total: 0 };
  // 反向代理前缀（如 /academic-admin）：由脚本自身 URL 推导（/admin.js → ""；/academic-admin/admin.js → "/academic-admin"）。
  var API_BASE = (function () {
    try {
      var s = document.currentScript;
      if (s && s.src) return new URL(s.src).pathname.replace(/\/admin\.js$/, "");
    } catch (e) { /* ignore */ }
    return "";
  })();

  function $(id) { return document.getElementById(id); }

  function h(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "class") node.className = attrs[k];
        else if (k === "text") node.textContent = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { node.appendChild(c instanceof Node ? c : document.createTextNode(String(c))); });
      else node.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function badge(text, cls) {
    return h("span", { class: "badge " + (cls || ""), text: String(text || "-") });
  }

  // ---------- 界面中文显示：仅展示层做中文化，接口字段名与枚举值（契约）保持不变 ----------
  var AUTHORIZATION_LABELS = { "open-licensed": "开放许可", "synthetic": "合成样例" };
  var DATA_STATUS_LABELS = { "open-licensed": "开放许可", "licensed": "开放许可", "sample": "合成样例", "synthetic": "合成样例" };
  var TRANSFORM_LABELS = { as_is: "原样", monthly_average: "月均值", month_end: "月末值", reciprocal: "取倒数", none: "原样" };
  var ACTION_LABELS = { aggregate: "聚合", login: "登录", logout: "登出", healthcheck: "健康巡检", apikey_create: "生成密钥", apikey_revoke: "撤销密钥", user_create: "新建用户", user_revoke: "撤销用户" };
  var KIND_LABELS = { aggregation: "聚合", admin: "管理端", api_call: "调用" };
  var COUNT_KEY_LABELS = { "synthetic": "合成样例", "synthetic_b": "合成样例B", "open-licensed": "开放许可", "licensed": "开放许可", "sample": "合成样例", "v2": "结构 v2", "legacy": "历史结构" };
  function authLabel(v) { return v ? (AUTHORIZATION_LABELS[v] || String(v)) : "-"; }
  function statusLabel(v) { return v ? (DATA_STATUS_LABELS[v] || String(v)) : "-"; }
  function countKeyLabel(k) { return COUNT_KEY_LABELS[k] || k; }

  function toast(msg, isError) {
    var el = $("toast");
    el.textContent = msg;
    el.className = "toast show" + (isError ? " error" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = "toast"; }, 3200);
  }

  function toastError(err) { toast(err && err.message ? err.message : String(err), true); }

  function api(path, options) {
    options = options || {};
    var headers = options.headers || {};
    var opts = { method: options.method || "GET", credentials: "same-origin", headers: headers };
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(options.body);
    }
    if (opts.method !== "GET" && path !== "/api/login") headers["X-CSRF-Token"] = csrf;
    return fetch(API_BASE + path, opts).then(function (resp) {
      return resp.json().catch(function () { return { ok: false, error: { message: "响应格式异常" } }; })
        .then(function (data) {
          if (resp.status === 401 && path !== "/api/login") {
            showLogin();
            throw new Error(data && data.error ? data.error.message : "请先登录");
          }
          if (!resp.ok || !data.ok) throw new Error((data && data.error && data.error.message) || ("请求失败（HTTP " + resp.status + "）"));
          return data;
        });
    });
  }

  function showLogin() {
    csrf = "";
    catalogCache = null;
    docsCache = null;
    currentTab = "overview";
    $("app-view").hidden = true;
    $("login-view").hidden = false;
    $("login-password").focus();
  }

  function fillTable(tbody, rows, cols, emptyText) {
    tbody.replaceChildren();
    if (!rows.length) {
      tbody.appendChild(h("tr", null, h("td", { colspan: String(cols), text: emptyText || "暂无数据" })));
      return;
    }
    rows.forEach(function (r) { tbody.appendChild(r); });
  }

  function fillOptions(select, options, preferred) {
    var current = preferred !== undefined ? preferred : select.value;
    select.replaceChildren();
    options.forEach(function (o) {
      select.appendChild(h("option", { value: o.value, text: o.label }));
    });
    if (options.some(function (o) { return o.value === current; })) select.value = current;
  }

  function formatCounts(map) {
    var keys = Object.keys(map || {});
    if (!keys.length) return "-";
    return keys.map(function (k) { return countKeyLabel(k) + "=" + map[k]; }).join("，");
  }

  function jsonCell(value) {
    return h("td", null, h("details", null,
      h("summary", { text: "查看 JSON" }),
      h("pre", { text: JSON.stringify(value, null, 2) })
    ));
  }

  function logRow(e) {
    var isAgg = e.kind === "aggregation";
    var isCall = e.kind === "api_call";
    var object = isAgg ? (e.capability || "-")
      : (isCall ? (e.tool || e.path || e.transport || "-") : (e.target || "-"));
    var detail;
    if (isAgg) {
      var sourceText = "-";
      if (Array.isArray(e.source_details) && e.source_details.length) {
        sourceText = e.source_details.map(function (s) {
          return s.source + ":" + (s.count || 0) + (s.ok === false ? "(失败)" : "");
        }).join(",");
      } else if (Array.isArray(e.sources) && e.sources.length) {
        sourceText = e.sources.join(",");
      }
      detail = "记录=" + (e.record_count || 0)
        + " 冲突=" + (e.conflicts || 0)
        + " 来源=" + sourceText
        + (e.archive_file ? " 文件=" + e.archive_file : "")
        + (e.batch_id ? " 批次=" + e.batch_id : "");
    } else if (isCall) {
      detail = "传输=" + (e.transport || "-")
        + " · 状态=" + (e.status !== undefined ? e.status : "-")
        + " · " + (e.ok ? "成功" : "失败")
        + " · " + (typeof e.duration_ms === "number" ? e.duration_ms + "毫秒" : "-")
        + (e.error_code !== undefined && e.error_code !== null ? " · 错误码=" + e.error_code : "");
    } else {
      detail = e.detail || "-";
    }
    return h("tr", null,
      h("td", { text: e.time || "-" }),
      h("td", null, badge(isAgg ? "聚合" : (isCall ? "调用" : "管理端"), isAgg ? "ok" : (isCall ? "info" : "warn"))),
      h("td", { text: ACTION_LABELS[e.action] || e.action || "-" }),
      h("td", { text: object }),
      h("td", { text: detail })
    );
  }

  // ---------------- 认证与导航 ----------------

  function fetchCatalog(force) {
    if (!force && catalogCache) return Promise.resolve(catalogCache);
    return api("/api/catalog").then(function (data) {
      catalogCache = data;
      populateCatalogSelects(data.capabilities);
      if (currentTab === "catalog") renderCatalog(data);
      return data;
    });
  }

  function populateCatalogSelects(caps) {
    var aggOpts = [{ value: "all", label: "全部（" + caps.length + " 个能力）" }];
    var archiveOpts = [{ value: "", label: "全部" }];
    caps.forEach(function (c) {
      aggOpts.push({ value: c.id, label: c.label + "（" + c.id + "）" });
      archiveOpts.push({ value: c.id, label: c.label + "（" + c.id + "）" });
    });
    fillOptions($("agg-capability"), aggOpts, $("agg-capability").value || "all");
    fillOptions($("archive-capability"), archiveOpts, archiveState.capability || $("archive-capability").value);
  }

  function setTab(name, updateHash) {
    if (TAB_NAMES.indexOf(name) === -1) name = "overview";
    currentTab = name;
    Array.prototype.forEach.call(document.querySelectorAll(".tab-btn"), function (b) {
      var active = b.dataset.tab === name;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    Array.prototype.forEach.call(document.querySelectorAll(".tab-panel"), function (p) {
      p.hidden = p.id !== "tab-" + name;
    });
    if (updateHash) history.replaceState(null, "", "#" + name);
    refreshTab(name);
  }

  function refreshTab(name) {
    if (name === "overview") loadOverview();
    else if (name === "catalog") fetchCatalog(true).catch(toastError);
    else if (name === "archive") fetchCatalog(false).then(loadArchive).catch(toastError);
    else if (name === "quality") fetchCatalog(false).then(loadQuality).catch(toastError);
    else if (name === "docs") loadDocumentation(false);
    else if (name === "billing") loadKeys();
    else if (name === "sources") fetchCatalog(false).then(loadSources).catch(toastError);
    else if (name === "logs") loadLogs();
  }

  function showApp() {
    $("login-view").hidden = true;
    $("app-view").hidden = false;
    var initial = (location.hash || "").replace(/^#/, "");
    if (TAB_NAMES.indexOf(initial) === -1) initial = "overview";
    fetchCatalog(false).catch(toastError).then(function () { setTab(initial, false); });
  }

  $("login-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var pwd = $("login-password").value;
    if (!pwd) { $("login-status").textContent = "请输入管理密码"; $("login-status").className = "status error"; return; }
    $("login-submit").disabled = true;
    api("/api/login", { method: "POST", body: { password: pwd } })
      .then(function (data) {
        csrf = data.csrf_token || "";
        $("login-password").value = "";
        $("login-status").textContent = "";
        showApp();
      })
      .catch(function (err) { $("login-status").textContent = err.message; $("login-status").className = "status error"; })
      .then(function () { $("login-submit").disabled = false; });
  });

  $("logout-btn").addEventListener("click", function () {
    api("/api/logout", { method: "POST", body: {} }).catch(function () {}).then(function () {
      history.replaceState(null, "", location.pathname);
      archiveState = { capability: "", source: "", status: "", q: "", offset: 0, limit: 50, total: 0 };
      showLogin();
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll(".tab-btn"), function (btn) {
    btn.addEventListener("click", function () { setTab(btn.dataset.tab, true); });
  });

  // ---------------- 数据总览 ----------------

  function loadOverview() {
    api("/api/overview").then(function (data) {
      var alert = $("overview-alert");
      var emptyActions = $("overview-empty-actions");
      var archiveExists = Boolean(data.archive && data.archive.exists);
      var parsedRecords = data.archive ? (data.archive.parsed_records || 0) : 0;
      if (!archiveExists) {
        alert.className = "alert warn";
        alert.textContent = "尚无归档数据：manifest.json 尚未创建。这属于空归档状态，不是数据损坏；请执行一次聚合生成归档。";
        emptyActions.hidden = false;
      } else if (parsedRecords === 0) {
        alert.className = "alert warn";
        alert.textContent = "归档已初始化，但当前没有任何记录。可执行聚合生成数据。";
        emptyActions.hidden = false;
      } else {
        emptyActions.hidden = true;
        alert.className = "alert " + (data.quality.ok ? "ok" : "bad");
        alert.textContent = data.quality.ok
          ? "完整性检查通过：归档与合成样例数据源契约一致。"
          : "完整性检查未通过：错误 " + data.quality.error_count + " 项、告警 " + data.quality.warning_count + " 项；请到「数据质量」查看详情。";
      }
      var stats = [
        ["归档记录（实际解析）", data.archive.parsed_records],
        ["能力数量", data.capabilities.total],
        ["归档文件", data.archive.files],
        ["重复快照（告警）", data.archive.duplicate_snapshots],
        ["结构 v2 记录", data.archive.schema_v2_records],
        ["历史结构记录", data.archive.legacy_records],
        ["API/MCP 调用日志", data.logs && data.logs.call_log ? data.logs.call_log.entries : 0]
      ];
      var cov = data.archive_coverage;
      var rs = data.resilience_summary;
      stats.push(
        ["含开放许可记录的能力", cov ? (cov.capabilities_with_open_licensed + "/" + cov.capabilities_total) : "-"],
        ["仅合成样例记录的能力", cov ? cov.capabilities_only_synthetic : "-"],
        ["多源交叉校验能力", rs ? rs.crosscheck : "-"],
        ["等价指标组", rs ? rs.equivalent_groups : "-"]
      );
      var grid = $("overview-stats");
      grid.replaceChildren();
      stats.forEach(function (s) {
        grid.appendChild(h("div", { class: "stat" },
          h("div", { class: "num", text: String(s[1]) }),
          h("div", { class: "lbl", text: s[0] })
        ));
      });
      fillTable($("overview-recent"), (data.recent || []).map(logRow), 5, "暂无活动记录");
      $("overview-disclaimer").textContent = data.disclaimer || "";
    }).catch(toastError);
  }
  $("refresh-overview").addEventListener("click", loadOverview);
  $("goto-sources").addEventListener("click", function () { setTab("sources", true); });

  // ---------------- 数据目录 ----------------

  function miniFieldTable(fields) {
    var rows = (fields || []).map(function (f) {
      return h("tr", null,
        h("td", null, h("code", { text: f.name })),
        h("td", { text: f.type || "-" }),
        h("td", { text: f.unit || "-" }),
        h("td", { text: f.description || "-" })
      );
    });
    return h("div", { class: "table-wrap mini-table" },
      h("table", null,
        h("thead", null, h("tr", null,
          h("th", { text: "字段" }), h("th", { text: "类型" }),
          h("th", { text: "单位" }), h("th", { text: "说明" })
        )),
        h("tbody", null, rows)
      )
    );
  }

  function catalogCard(cap) {
    var meta = h("dl", { class: "kv" },
      h("div", null, h("dt", { text: "主键" }), h("dd", null, h("code", { text: cap.key }))),
      h("div", null, h("dt", { text: "默认参数" }), h("dd", null, h("code", { text: JSON.stringify(cap.defaultParams) }))),
      h("div", null, h("dt", { text: "归档记录" }), h("dd", { text: String(cap.archive ? cap.archive.total_records : 0) })),
      h("div", null, h("dt", { text: "最近归档" }), h("dd", { text: (cap.archive && cap.archive.last_archived_at) || "-" }))
    );
    var children = [
      h("div", { class: "cap-head" },
        h("div", null,
          h("h3", null, cap.label + " ", h("code", { text: cap.id })),
          h("p", { class: "cap-desc muted", text: cap.description })
        ),
        h("div", { class: "cap-badges" },
          badge(cap.domain || "-", "info"),
          badge(authLabel(cap.authorization), cap.authorization === "synthetic" ? "warn" : "ok"),
          badge("合成样例", "warn")
        )
      ),
      meta,
      miniFieldTable(cap.fields)
    ];
    if (cap.variants && cap.variants.length) {
      var variants = h("div", { class: "variants" });
      cap.variants.forEach(function (v) {
        variants.appendChild(h("p", { class: "muted", text: "字段变体 " + JSON.stringify(v.params) }));
        variants.appendChild(miniFieldTable(v.fields));
      });
      children.push(variants);
    }
    return h("article", { class: "cap-card" }, children);
  }

  function renderCatalog(data) {
    $("catalog-summary").textContent = "记录结构 v" + data.record_schema.version
      + " · " + data.capabilities.length + " 个能力 · 默认样例数据源 " + data.provider.name + "（" + authLabel(data.provider.authorization) + "）"
      + " · 数据目录为通用契约；样例数据不代表真实行情、财务或新闻；各能力的真实归档覆盖见「数据源与聚合」。";
    var list = $("catalog-list");
    list.replaceChildren();
    data.capabilities.forEach(function (cap) { list.appendChild(catalogCard(cap)); });
    var schemaRows = data.record_schema.fields.map(function (f) {
      return h("tr", null,
        h("td", null, h("code", { text: f.name })),
        h("td", { text: f.type || "-" }),
        h("td", { text: f.required ? "是" : "否" }),
        h("td", { text: f.description || "-" })
      );
    });
    fillTable($("record-schema-body"), schemaRows, 4, "暂无记录结构定义");
  }
  $("refresh-catalog").addEventListener("click", function () { fetchCatalog(true).catch(toastError); });

  // ---------------- 归档数据 ----------------

  function syncArchiveStateFromControls() {
    archiveState.capability = $("archive-capability").value;
    archiveState.source = $("archive-source").value;
    archiveState.status = $("archive-status").value;
    archiveState.q = $("archive-q").value.trim();
  }

  function applyArchiveFilters() {
    syncArchiveStateFromControls();
    archiveState.offset = 0;
    loadArchive();
  }

  function loadArchive() {
    var params = new URLSearchParams();
    params.set("latest", "false");
    params.set("limit", String(archiveState.limit));
    params.set("offset", String(archiveState.offset));
    if (archiveState.capability) params.set("capability", archiveState.capability);
    if (archiveState.source) params.set("source", archiveState.source);
    if (archiveState.status) params.set("data_status", archiveState.status);
    if (archiveState.q) params.set("q", archiveState.q);
    var exportParams = new URLSearchParams(params.toString());
    exportParams.set("format", "jsonl");
    $("archive-download").setAttribute("href", API_BASE + "/api/archive/export?" + exportParams.toString());
    api("/api/archive?" + params.toString()).then(function (data) {
      var facets = data.facets || { sources: {}, data_statuses: {} };
      fillOptions($("archive-source"),
        [{ value: "", label: "全部" }].concat(Object.keys(facets.sources || {}).map(function (s) { return { value: s, label: s }; })),
        archiveState.source);
      fillOptions($("archive-status"),
        [{ value: "", label: "全部" }].concat(Object.keys(facets.data_statuses || {}).map(function (s) { return { value: s, label: statusLabel(s) }; })),
        archiveState.status);
      var archiveExists = Boolean(data.archive && data.archive.exists);
      if (!archiveExists) {
        $("archive-summary").textContent = "尚无归档数据（manifest.json 尚未创建）；本地文件目录 data/。";
      } else {
        $("archive-summary").textContent = "共 " + data.total + " 条匹配 / 全部 " + data.total_all
          + " 条；本地文件目录 data/；当前按归档时间倒序。";
      }
      var rows = data.items.map(function (r) {
        var auth = r.authorization || "-";
        var authCell = h("td", null, badge(authLabel(auth), auth === "synthetic" ? "warn" : "ok"));
        if (r.authorization_ref) authCell.appendChild(h("div", { class: "cell-sub", text: r.authorization_ref }));
        var batchCell = h("td", null,
          h("div", { text: r.batch_id || "历史记录" }),
          h("div", { class: "cell-sub", text: "结构 " + (r.schema_version ? "v" + r.schema_version : "历史结构（无版本号）") })
        );
        var capLabel = r.capability || "-";
        if (catalogCache && catalogCache.capabilities) {
          var found = catalogCache.capabilities.filter(function (c) { return c.id === r.capability; })[0];
          if (found) capLabel = found.label + "（" + r.capability + "）";
        }
        return h("tr", null,
          h("td", { text: r.archived_at || "-" }),
          h("td", { text: capLabel }),
          h("td", null, h("code", { text: r.key || "-" })),
          h("td", { text: r.source || "-" }),
          authCell,
          batchCell,
          h("td", null, badge(statusLabel(r.data_status), r.data_status === "sample" ? "warn" : "ok")),
          jsonCell(r.value)
        );
      });
      var emptyText;
      if (!archiveExists) emptyText = "尚无归档数据（尚未初始化，可到「数据源与聚合」执行聚合）";
      else if (data.total_all > 0) emptyText = "当前筛选无匹配记录，可调整筛选或点击「重置」";
      else emptyText = "暂无归档记录（可到「数据源与聚合」执行聚合）";
      fillTable($("archive-body"), rows, 8, emptyText);
      var start = data.total ? data.offset + 1 : 0;
      var end = Math.min(data.offset + data.items.length, data.total);
      $("archive-page").textContent = data.total
        ? "第 " + start + "–" + end + " 条 / 共 " + data.total + " 条"
        : "暂无记录";
      $("archive-prev").disabled = data.offset <= 0;
      $("archive-next").disabled = data.offset + archiveState.limit >= data.total;
      archiveState.total = data.total;
    }).catch(toastError);
  }
  $("refresh-archive").addEventListener("click", loadArchive);
  $("filter-archive").addEventListener("click", applyArchiveFilters);
  $("archive-capability").addEventListener("change", applyArchiveFilters);
  $("archive-source").addEventListener("change", applyArchiveFilters);
  $("archive-status").addEventListener("change", applyArchiveFilters);
  $("archive-q").addEventListener("keydown", function (ev) { if (ev.key === "Enter") applyArchiveFilters(); });
  $("reset-archive").addEventListener("click", function () {
    $("archive-capability").value = "";
    $("archive-source").value = "";
    $("archive-status").value = "";
    $("archive-q").value = "";
    archiveState.capability = ""; archiveState.source = ""; archiveState.status = ""; archiveState.q = "";
    archiveState.offset = 0;
    loadArchive();
  });
  $("archive-prev").addEventListener("click", function () {
    archiveState.offset = Math.max(0, archiveState.offset - archiveState.limit);
    loadArchive();
  });
  $("archive-next").addEventListener("click", function () {
    archiveState.offset += archiveState.limit;
    loadArchive();
  });

  // ---------------- 数据质量 ----------------

  function issueRow(level, text) {
    var cls = level === "ERROR" ? "bad" : (level === "INFO" ? "info" : "warn");
    return h("div", { class: "issue" },
      badge(level === "ERROR" ? "错误" : (level === "INFO" ? "提示" : "告警"), cls),
      h("span", { text: text })
    );
  }

  function loadQuality() {
    api("/api/quality").then(function (data) {
      var check = data.check;
      var summary = check.archive.summary;
      var hasRecords = (summary.parsed_records || 0) > 0;
      var archiveExists = data.archive_exists !== undefined
        ? Boolean(data.archive_exists)
        : !check.archive.errors.some(function (e) { return /缺少 manifest\.json|归档目录不存在/.test(e); });
      var errorsToShow = check.archive.errors.filter(function (e) {
        return !(!archiveExists && /缺少 manifest\.json|归档目录不存在/.test(e));
      });
      var stats = [
        ["整体检查", !archiveExists ? "未初始化" : (!hasRecords ? "空归档" : (check.ok ? "通过" : "失败"))],
        ["归档错误", errorsToShow.length],
        ["告警", check.archive.warnings.length],
        ["重复快照", summary.duplicate_snapshots],
        ["结构 v2 记录", summary.schema_v2_records],
        ["历史结构记录", summary.legacy_records],
        ["已解析记录", summary.parsed_records],
        ["归档文件", summary.files]
      ];
      var grid = $("quality-summary");
      grid.replaceChildren();
      stats.forEach(function (s) {
        grid.appendChild(h("div", { class: "stat" },
          h("div", { class: "num", text: String(s[1]) }),
          h("div", { class: "lbl", text: s[0] })
        ));
      });
      var alert = $("quality-alert");
      if (!archiveExists) {
        alert.className = "alert warn";
        alert.textContent = "尚无归档数据：manifest.json 尚未创建（空归档状态，不是数据损坏）；检查时间 "
          + check.checked_at + "；数据源契约" + (check.provider.ok ? "通过" : "失败") + "。";
      } else if (!hasRecords) {
        alert.className = "alert warn";
        alert.textContent = "归档已初始化，但暂无归档记录（空归档状态）；执行聚合后可生成数据；检查时间 "
          + check.checked_at + "；数据源契约" + (check.provider.ok ? "通过" : "失败") + "。";
      } else {
        alert.className = "alert " + (check.ok ? "ok" : "bad");
        alert.textContent = (check.ok ? "完整性检查通过" : "完整性检查未通过")
          + "；检查时间 " + check.checked_at
          + "；记录结构 v" + check.record_schema_version
          + "；数据源契约" + (check.provider.ok ? "通过" : "失败") + "。";
      }

      var issues = $("quality-issues");
      issues.replaceChildren();
      var issueCount = 0;
      if (!archiveExists) {
        issues.appendChild(issueRow("INFO", "归档尚未初始化：执行一次聚合后会自动生成 manifest.json 与 JSONL 文件（此状态不是数据损坏）。"));
        issueCount += 1;
      } else if (!hasRecords) {
        issues.appendChild(issueRow("INFO", "归档已初始化，但当前没有任何记录；执行聚合后可生成数据。"));
        issueCount += 1;
      }
      errorsToShow.forEach(function (e) { issues.appendChild(issueRow("ERROR", e)); issueCount += 1; });
      check.archive.warnings.forEach(function (w) { issues.appendChild(issueRow("WARN", w)); issueCount += 1; });
      (check.provider.extra_capabilities || []).forEach(function (c) {
        issues.appendChild(issueRow("ERROR", "provider 声明了目录之外的能力：" + c)); issueCount += 1;
      });
      if (!issueCount) issues.appendChild(h("p", { class: "muted", text: "未发现完整性问题。" }));

      var capRows = [];
      if (archiveExists && hasRecords) {
        var byCap = summary.by_capability || {};
        var ids = [];
        if (catalogCache && catalogCache.capabilities) {
          catalogCache.capabilities.forEach(function (c) { ids.push(c.id); });
        }
        Object.keys(byCap).forEach(function (k) { if (ids.indexOf(k) === -1) ids.push(k); });
        capRows = ids.map(function (id) {
          var s = byCap[id] || {
            manifest_records: 0, parsed_records: 0, files: 0, duplicate_snapshots: 0,
            legacy_records: 0, schema_v2_records: 0, sources: {}, authorizations: {}
          };
          return h("tr", null,
            h("td", null, h("code", { text: id })),
            h("td", { text: String(s.manifest_records) }),
            h("td", { text: String(s.parsed_records) }),
            h("td", { text: String(s.files) }),
            h("td", { text: String(s.duplicate_snapshots) }),
            h("td", { text: String(s.legacy_records) }),
            h("td", { text: String(s.schema_v2_records) }),
            h("td", { text: formatCounts(s.sources) }),
            h("td", { text: formatCounts(s.authorizations) })
          );
        });
      }
      fillTable($("quality-archive-body"), capRows, 9,
        !archiveExists ? "暂无归档数据（尚未初始化，可执行聚合）"
          : (!hasRecords ? "暂无归档数据（空归档，可执行聚合）" : "暂无归档数据"));

      var providerRows = check.provider.checks.map(function (c) {
        return h("tr", null,
          h("td", null, h("code", { text: c.capability })),
          h("td", null, badge(c.ok ? "通过" : "失败", c.ok ? "ok" : "bad")),
          h("td", { text: String(c.rows || 0) }),
          h("td", { text: statusLabel(c.data_status) }),
          h("td", null, badge(c.fields_match ? "一致" : "不一致", c.fields_match ? "ok" : "bad")),
          h("td", { text: c.error || "-" })
        );
      });
      fillTable($("quality-provider-body"), providerRows, 6, "暂无 provider 检查结果");

      var logRows = [
        ["aggregation_log.jsonl", data.logs.aggregation],
        ["admin_audit.jsonl", data.logs.admin_audit],
        ["api_calls.jsonl（调用）", data.logs.call_log || { exists: false, entries: 0, invalid_lines: 0, last_time: null }]
      ].map(function (pair) {
        var name = pair[0], s = pair[1];
        return h("tr", null,
          h("td", null, h("code", { text: name })),
          h("td", null, badge(s.exists ? "存在" : "缺失", s.exists ? "ok" : "warn")),
          h("td", { text: String(s.entries) }),
          h("td", null, badge(s.invalid_lines || 0, s.invalid_lines ? "bad" : "ok")),
          h("td", { text: s.last_time || "-" })
        );
      });
      fillTable($("quality-log-body"), logRows, 5, "暂无日志信息");
    }).catch(toastError);
  }
  $("refresh-quality").addEventListener("click", loadQuality);

  // ---------------- 数据源与聚合 ----------------

  var RESILIENCE_MODE_LABELS = {
    crosscheck: "多源交叉校验 + 自动切换",
    failover_only: "仅自动切换（不做交叉校验）",
    single_source: "单源（无备份）",
    no_source: "无已加载源"
  };
  var HEALTHCHECK_STATUS_LABELS = {
    consistent: "一致",
    inconsistent: "不一致",
    no_overlap: "无重叠主键",
    failed: "失败",
    single_source: "单源（未校验）",
    no_source: "无源",
    failover_only: "仅自动切换（未校验）"
  };

  function candidateText(list) {
    if (!Array.isArray(list) || !list.length) return "-";
    return list.map(function (c) { return c.source + (c.loaded ? "（已加载）" : "（未加载）"); }).join("，");
  }

  function renderResilience(resilience, error) {
    if (!resilience) {
      $("resilience-summary").textContent = error ? ("读取容灾策略失败：" + error) : "未配置多源策略";
      fillTable($("resilience-body"), [], 5, "暂无容灾策略");
      return;
    }
    var s = resilience.summary || {};
    $("resilience-summary").textContent = "策略 v" + ((resilience.policy && resilience.policy.version) || "-")
      + "：共 " + (s.total || 0) + " 个能力 — 可交叉校验 " + (s.crosscheck || 0)
      + "，仅自动切换 " + (s.failover_only || 0) + "，单源 " + (s.single_source || 0)
      + "，无已加载源 " + (s.no_source || 0) + "；等价指标组 " + (s.equivalent_groups || 0) + " 组（覆盖 "
      + (s.equivalents || 0) + " 个能力）。";
    var rows = (resilience.capabilities || []).map(function (c) {
      var cls = c.mode === "crosscheck" ? "ok" : (c.mode === "failover_only" ? "info" : (c.mode === "single_source" ? "warn" : "bad"));
      var eqGroups = c.equivalents || [];
      var eqCell = h("td", null, h("span", { text: eqGroups.map(function (e) { return e.id; }).join(", ") || "-" }));
      if (eqGroups.length) {
        eqCell.appendChild(h("div", {
          class: "cell-sub",
          text: eqGroups.map(function (e) {
            return e.id + "：" + (e.members || []).map(function (m) {
              return m.source + "→" + m.indicator
                + (m.period_transform && m.period_transform !== "as_is" ? "[" + (TRANSFORM_LABELS[m.period_transform] || m.period_transform) + "]" : "")
                + (m.value_transform && m.value_transform !== "none" ? "[" + (TRANSFORM_LABELS[m.value_transform] || m.value_transform) + "]" : "");
            }).join(" ↔ ");
          }).join("；")
        }));
      }
      return h("tr", null,
        h("td", null, h("code", { text: c.capability })),
        h("td", { text: candidateText(c.order) }),
        h("td", { text: candidateText(c.crosscheck) }),
        h("td", { text: (c.fields_filter || []).join(", ") || "-" }),
        eqCell,
        h("td", null, badge(RESILIENCE_MODE_LABELS[c.mode] || c.mode, cls))
      );
    });
    fillTable($("resilience-body"), rows, 6, "暂无容灾策略");
  }

  function renderHealthcheck(latest) {
    var body = $("healthcheck-body");
    if (!latest || !latest.exists || !latest.result) {
      var msg = latest && latest.error
        ? ("读取最近巡检快照失败：" + latest.error)
        : "尚无巡检快照：点击下方按钮运行（只读），或执行 node tools/academic_data_ops.js healthcheck --write。";
      $("healthcheck-summary").textContent = msg;
      fillTable(body, [], 8, "暂无巡检结果");
      return;
    }
    var result = latest.result;
    var s = result.summary || {};
    $("healthcheck-summary").textContent = "最近快照：" + latest.file + "（保存于 " + (latest.saved_at || "-")
      + "，巡检时间 " + (result.generated_at || "-") + "）— 总体：" + (result.ok ? "全部多源能力一致" : "存在差异/失败/部分源失败/单源")
      + "；多源 " + (s.multi_source || 0) + "：一致 " + (s.consistent || 0) + " / 不一致 " + (s.inconsistent || 0)
      + " / 无重叠 " + (s.no_overlap || 0) + " / 失败 " + (s.failed || 0)
      + " / 部分源失败 " + (s.partial_failures || 0)
      + "；仅自动切换 " + (s.failover_only || 0) + "；单源 " + (s.single_source || 0) + "；无源 " + (s.no_source || 0) + "。";
    var rows = (result.results || []).map(function (r) {
      var cls = r.status === "consistent" ? "ok" : (r.status === "failed" || r.status === "inconsistent" ? "bad" : "warn");
      var statusCell = h("td", null, badge(HEALTHCHECK_STATUS_LABELS[r.status] || r.status, cls));
      if (Array.isArray(r.equivalents_applied) && r.equivalents_applied.length) {
        statusCell.appendChild(h("div", { class: "cell-sub", text: "等价组 " + r.equivalents_applied.length + " 个" }));
      }
      if (Array.isArray(r.sources_failed) && r.sources_failed.length) {
        statusCell.appendChild(h("div", {
          class: "cell-sub",
          text: "失败源：" + r.sources_failed.map(function (f) { return f.source + (f.error_code ? "（" + f.error_code + "）" : ""); }).join(", ")
        }));
      }
      return h("tr", null,
        h("td", null, h("code", { text: r.capability })),
        statusCell,
        h("td", { text: (r.available_sources || []).join(", ") || "-" }),
        h("td", { text: r.multi_source ? String(r.overlap_keys == null ? "-" : r.overlap_keys) : "-" }),
        h("td", { text: r.multi_source ? String(r.matched_keys == null ? "-" : r.matched_keys) : "-" }),
        h("td", { text: r.multi_source ? String(r.compared_fields == null ? "-" : r.compared_fields) : "-" }),
        h("td", { text: r.multi_source ? String(r.discrepancies_count == null ? "-" : r.discrepancies_count) : "-" }),
        h("td", { text: r.fields_filter ? r.fields_filter.join(", ") : "-" })
      );
    });
    fillTable(body, rows, 8, "暂无巡检结果");
  }

  function loadSources() {
    api("/api/sources").then(function (data) {
      $("open-licensed-note").textContent = data.open_licensed_note || "";
      var providerRows = data.providers.map(function (p) {
        return h("tr", null,
          h("td", { text: p.name }),
          h("td", null, badge(authLabel(p.authorization), p.authorization === "synthetic" ? "warn" : "ok")),
          h("td", null, badge(p.status, "ok")),
          h("td", null, badge(statusLabel(p.data_status), "warn")),
          h("td", { text: p.capabilities.join(", ") }),
          h("td", { text: p.note })
        );
      });
      fillTable($("provider-body"), providerRows, 6, "暂无数据源");

      var registry = data.source_registry;
      if (registry) {
        var registrySources = registry.sources || [];
        var pendingEnableCount = registrySources.filter(function (s) {
          return s.status === "pending_authorization" && s.authorization === "open-licensed" && s.license_file_exists;
        }).length;
        var pendingAuthCount = registry.summary.pending_authorization - pendingEnableCount;
        var excludedCount = registry.summary.excluded || 0;
        $("source-registry-summary").textContent = "共 " + registry.summary.total + " 个来源：已启用 "
          + registry.summary.enabled + "，待启用 " + pendingEnableCount + "，待授权 " + pendingAuthCount
          + "，已排除 " + excludedCount + "，阻塞 " + registry.summary.blocked
          + "。外部源需提供 licenses/<id>/LICENSE.md 等许可文件并完成 Provider 实现后才能启用（详见 docs/data-sources.md）。";
        var statusLabels = {
          enabled: "已启用",
          pending_authorization: "待授权",
          blocked: "已阻塞",
          disabled: "已停用",
          excluded: "已排除"
        };
        var registryRows = registrySources.map(function (s) {
          var authCell = h("td", null, badge(
            s.authorization ? authLabel(s.authorization) : "未配置",
            s.authorization === "open-licensed" ? "ok" : (s.authorization === "synthetic" ? "warn" : "")
          ));
          if (s.authorization_ref) {
            authCell.appendChild(h("div", {
              class: "cell-sub",
              text: s.authorization_ref + (s.license_file_exists ? "（存在）" : "（缺失）")
            }));
          }
          if (s.credential_env) {
            var credentialState = typeof s.credential_env_present === "boolean"
              ? (s.credential_env_present ? "（已检测到）" : "（未检测到）") : "";
            authCell.appendChild(h("div", {
              class: "cell-sub",
              text: "凭据环境变量：" + s.credential_env + credentialState
            }));
          }
          var blockers = Array.isArray(s.blockers) ? s.blockers : [];
          var detail = blockers.length
            ? blockers.slice(0, 2).join("；") + (blockers.length > 2 ? "；…（共 " + blockers.length + " 项）" : "")
            : (s.notes || "-");
          var statusLabel = statusLabels[s.status] || s.status;
          if (s.status === "pending_authorization" && s.authorization === "open-licensed" && s.license_file_exists) {
            statusLabel = "待启用";
          }
          return h("tr", null,
            h("td", null, h("div", { text: s.name }), h("div", { class: "cell-sub", text: s.id })),
            h("td", { text: s.kind === "external" ? "外部" : "合成样例" }),
            h("td", null, badge(
              statusLabel,
              s.status === "enabled" ? "ok" : (s.status === "blocked" ? "bad" : "warn")
            )),
            authCell,
            h("td", { text: (s.capabilities || []).join(", ") || "-" }),
            h("td", { text: detail || "-" })
          );
        });
        fillTable($("source-registry-body"), registryRows, 6, "暂无外部数据源配置");
      }

      renderResilience(data.resilience, data.resilience_error);
      renderHealthcheck(data.latest_healthcheck);

      var caps = data.archive && data.archive.capabilities ? data.archive.capabilities : {};
      var capRows = data.capabilities.map(function (c) {
        var rec = caps[c.capability] ? caps[c.capability].total_records : 0;
        return h("tr", null,
          h("td", null, h("code", { text: c.capability })),
          h("td", { text: c.label || "-" }),
          h("td", { text: c.domain || "-" }),
          h("td", { text: c.provider }),
          h("td", null, badge(c.status === "synthetic-implemented" ? "合成样例已实现" : c.status, "ok")),
          h("td", { text: String(rec || 0) })
        );
      });
      fillTable($("capability-body"), capRows, 6, "暂无能力");

      var breakdown = Array.isArray(data.source_breakdown) ? data.source_breakdown : [];
      var breakdownRows = [];
      breakdown.forEach(function (cap) {
        var label = (cap.label || cap.capability) + "（" + cap.capability + "）";
        if (!cap.sources || !cap.sources.length) return;
        cap.sources.forEach(function (s) {
          var authCell = h("td", null, badge(
            (s.authorizations || []).map(authLabel).join("、") || "-",
            (s.authorizations || []).indexOf("synthetic") >= 0 ? "warn" : "ok"
          ));
          if (s.authorization_refs && s.authorization_refs.length) {
            authCell.appendChild(h("div", { class: "cell-sub", text: s.authorization_refs.join(", ") }));
          }
          breakdownRows.push(h("tr", null,
            h("td", { text: label }),
            h("td", null, h("code", { text: s.source })),
            authCell,
            h("td", { text: String(s.records || 0) }),
            h("td", { text: String(s.latest_records || 0) }),
            h("td", { text: (s.data_statuses || []).map(statusLabel).join("、") || "-" }),
            h("td", { text: s.last_archived_at || "-" }),
            h("td", { text: formatCounts(s.schema_versions) })
          ));
        });
      });
      fillTable($("source-breakdown-body"), breakdownRows, 8, "暂无聚合数据来源（可执行下方聚合）");
      var coverage = data.archive_coverage;
      if (coverage && !coverage.error) {
        var coverageText = "归档真实覆盖：" + coverage.capabilities_with_open_licensed + "/" + coverage.capabilities_total
          + " 个能力含开放许可记录；仅合成样例记录 " + coverage.capabilities_only_synthetic
          + " 个；无任何记录 " + coverage.capabilities_without_records + " 个。";
        if (Array.isArray(coverage.without_open_licensed) && coverage.without_open_licensed.length) {
          coverageText += " 未含真实记录的能力：" + coverage.without_open_licensed.join(", ") + "。";
        }
        $("archive-coverage-summary").textContent = coverageText;
      } else {
        $("archive-coverage-summary").textContent = "归档真实覆盖：读取失败" + (coverage && coverage.error ? "（" + coverage.error + "）" : "");
      }

      var batchRows = (Array.isArray(data.recent_batches) ? data.recent_batches : []).map(function (b) {
        var sourceText;
        if (Array.isArray(b.source_details) && b.source_details.length) {
          sourceText = b.source_details.map(function (s) {
            return s.source + ":" + (s.count || 0) + (s.ok === false ? "(失败" + (s.error_code ? ":" + s.error_code : "") + ")" : "");
          }).join(",");
        } else {
          sourceText = (b.sources || []).join(",") || "-";
        }
        if (Array.isArray(b.attempts) && b.attempts.length) {
          sourceText += " ｜ 尝试: " + b.attempts.map(function (a) {
            return a.source + "→" + (a.ok === true ? "ok" : (a.ok === false ? "失败" + (a.error_code ? "(" + a.error_code + ")" : "") : "-"));
          }).join(" → ") + (b.fallback_used === true ? "（已自动切换）" : "");
        }
        var modeLabel = b.mode === "failover" ? "多源自动切换"
          : (b.mode === "failover-no-policy-all-sources" ? "全源聚合（该能力无 order）"
            : (b.mode ? String(b.mode) : "默认聚合（未记录模式）"));
        return h("tr", null,
          h("td", { text: b.time || "-" }),
          h("td", { text: b.capability || "-" }),
          h("td", null, b.batch_id
            ? h("code", { text: b.batch_id })
            : h("span", { class: "muted", text: "未记录（旧日志）" })),
          h("td", { text: modeLabel }),
          h("td", { text: String(b.record_count || 0) }),
          h("td", { text: sourceText }),
          h("td", { text: String(b.conflicts || 0) }),
          h("td", { text: b.archive_file || "-" })
        );
      });
      fillTable($("recent-batches-body"), batchRows, 8, "暂无聚合批次");
    }).catch(toastError);
  }
  $("refresh-sources").addEventListener("click", loadSources);

  $("run-aggregate").addEventListener("click", function () {
    var cap = $("agg-capability").value;
    var failover = $("agg-failover").checked;
    var btn = $("run-aggregate");
    btn.disabled = true;
    $("agg-status").textContent = failover ? "正在聚合（多源自动切换）…" : "正在聚合…";
    api("/api/aggregate", { method: "POST", body: { capability: cap, failover: failover } })
      .then(function (data) {
        var total = data.results.reduce(function (a, r) { return a + (r.record_count || 0); }, 0);
        var failed = data.results.filter(function (r) { return !r.ok; });
        var switched = data.results.filter(function (r) { return r.fallback_used; })
          .map(function (r) { return r.capability + "→" + (r.source || "-"); });
        if (failed.length) {
          $("agg-status").textContent = "存在失败：" + failed.length + " 个能力；归档 " + total + " 条记录"
            + (switched.length ? "；发生切换：" + switched.join(", ") : "");
          toast("聚合存在失败：" + failed.length + " 个能力", true);
        } else {
          $("agg-status").textContent = "完成：" + (failover ? "自动切换模式，" : "") + "归档 " + total + " 条记录"
            + (switched.length ? "；发生切换：" + switched.join(", ") : "");
          toast("聚合完成，归档 " + total + " 条");
        }
        fetchCatalog(true).catch(function () {});
        loadSources();
      })
      .catch(function (err) { $("agg-status").textContent = "失败：" + err.message; toastError(err); })
      .then(function () { btn.disabled = false; });
  });

  $("run-healthcheck").addEventListener("click", function () {
    var btn = $("run-healthcheck");
    btn.disabled = true;
    $("healthcheck-status").textContent = "正在巡检（只读，可能需要 30–60 秒）…";
    api("/api/healthcheck", { method: "POST", body: {} })
      .then(function (data) {
        var s = (data.result && data.result.summary) || {};
        $("healthcheck-status").textContent = data.result && data.result.ok
          ? "巡检完成：全部多源能力一致"
          : "巡检完成：存在差异/失败/单源";
        toast("巡检完成：一致 " + (s.consistent || 0) + "，不一致 " + (s.inconsistent || 0) + "，失败 " + (s.failed || 0));
        renderHealthcheck(data.latest_healthcheck);
      })
      .catch(function (err) { $("healthcheck-status").textContent = "失败：" + err.message; toastError(err); })
      .then(function () { btn.disabled = false; });
  });

  // ---------------- 日志 ----------------

  function loadLogs() {
    var kind = $("log-kind").value;
    api("/api/logs?limit=200" + (kind ? "&kind=" + encodeURIComponent(kind) : ""))
      .then(function (data) {
        $("log-summary").textContent = "共 " + data.total + " 条" + (kind ? "（类型：" + (KIND_LABELS[kind] || kind) + "）" : "");
        var emptyText = "暂无日志";
        if (kind === "aggregation") emptyText = "暂无聚合日志（执行聚合后生成）";
        else if (kind === "admin") emptyText = "暂无管理端日志";
        else if (kind === "api_call") emptyText = "暂无调用日志（启动数据 API/MCP 并产生调用后会自动记录到 logs/api_calls.jsonl）";
        fillTable($("log-body"), (data.items || []).map(logRow), 5, emptyText);
      })
      .catch(toastError);
  }
  $("refresh-logs").addEventListener("click", loadLogs);
  $("log-kind").addEventListener("change", loadLogs);

  // ---------------- 接口文档 ----------------

  function setDocTab(name) {
    docsState.tab = name === "mcp" ? "mcp" : "http";
    Array.prototype.forEach.call(document.querySelectorAll(".subtab-btn"), function (b) {
      var active = b.dataset.docTab === docsState.tab;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    $("docs-http-panel").hidden = docsState.tab !== "http";
    $("docs-mcp-panel").hidden = docsState.tab !== "mcp";
  }

  function showOtherDoc(text) {
    var el = $("docs-other-raw");
    el.hidden = false;
    el.textContent = text;
    if (el.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function renderDocumentation(cache) {
    var data = cache.meta;
    $("docs-meta").textContent = "HTTP 默认地址 " + data.http.base_url + "；" + data.http.auth
      + "；MCP 协议版本 " + data.mcp.protocol_versions.join(" / ")
      + "；当前启用合成样例与多个开放许可来源（AKShare 全部 83 个能力，以及 BaoStock、World Bank、BIS、ECB、Eurostat 等），全部接口只读。";
    $("docs-http-summary").textContent = "HTTP REST 只读接口；OpenAPI 规范可由数据 API 的 "
      + data.http.openapi_path + " 获取，或点击下方按钮打开管理员侧 OpenAPI JSON。";

    var endpoints = $("docs-http-endpoints");
    endpoints.replaceChildren();
    data.http.endpoints.forEach(function (ep) {
      var badges = h("div", { class: "cap-badges" },
        h("span", { class: "method-badge " + ep.method.toLowerCase(), text: ep.method }),
        badge(ep.auth || "-", ep.auth && ep.auth.indexOf("公开") === 0 ? "ok" : "warn")
      );
      var card = h("article", { class: "doc-card" },
        h("div", { class: "doc-card-head" },
          h("div", null,
            h("h3", null, h("code", { text: ep.path }), " ", h("span", { class: "muted", text: ep.summary || "" })),
            h("p", { class: "cap-desc muted", text: ep.description || "" })
          ),
          badges
        )
      );
      if (ep.parameters && ep.parameters.length) {
        var rows = ep.parameters.map(function (p) {
          var desc = (p.description || "-") + (p.enum ? "（可选值：" + p.enum.join(" / ") + "）" : "");
          return h("tr", null,
            h("td", null, h("code", { text: p.name })),
            h("td", { text: p.in || "-" }),
            h("td", { text: p.required ? "是" : "否" }),
            h("td", { text: p.type || "-" }),
            h("td", { text: p.default === null || p.default === undefined ? "-" : String(p.default) }),
            h("td", { text: desc })
          );
        });
        card.appendChild(h("div", { class: "table-wrap mini-table" },
          h("table", null,
            h("thead", null, h("tr", null,
              h("th", { text: "参数" }), h("th", { text: "位置" }), h("th", { text: "必填" }),
              h("th", { text: "类型" }), h("th", { text: "默认" }), h("th", { text: "说明" })
            )),
            h("tbody", null, rows)
          )
        ));
      }
      endpoints.appendChild(card);
    });
    $("docs-http-raw").textContent = cache.httpRaw;

    $("docs-mcp-summary").textContent = "协议版本：" + data.mcp.protocol_versions.join(" / ")
      + "（默认 " + data.mcp.default_protocol_version + "）；" + data.mcp.result_format;
    var tools = $("docs-mcp-tools");
    tools.replaceChildren();
    data.mcp.tools.forEach(function (tool) {
      var props = tool.inputSchema && tool.inputSchema.properties ? tool.inputSchema.properties : {};
      var required = tool.inputSchema && Array.isArray(tool.inputSchema.required) ? tool.inputSchema.required : [];
      var propRows = Object.keys(props).map(function (name) {
        var p = props[name] || {};
        var desc = (p.description || "-") + (Array.isArray(p.enum) ? "（可选值：" + p.enum.join(" / ") + "）" : "");
        return h("tr", null,
          h("td", null, h("code", { text: name })),
          h("td", { text: p.type || "-" }),
          h("td", { text: required.indexOf(name) >= 0 ? "是" : "否" }),
          h("td", { text: p.default === undefined ? "-" : String(p.default) }),
          h("td", { text: desc })
        );
      });
      var card = h("article", { class: "doc-card" },
        h("div", { class: "doc-card-head" },
          h("div", null,
            h("h3", null, h("code", { text: tool.name }), " ",
              h("span", { class: "muted", text: tool.annotations && tool.annotations.title ? tool.annotations.title : "" })),
            h("p", { class: "cap-desc muted", text: tool.description || "" })
          ),
          h("div", { class: "cap-badges" }, badge("只读", "ok"), badge("structuredContent", "info"))
        )
      );
      if (propRows.length) {
        card.appendChild(h("div", { class: "table-wrap mini-table" },
          h("table", null,
            h("thead", null, h("tr", null,
              h("th", { text: "参数" }), h("th", { text: "类型" }), h("th", { text: "必填" }),
              h("th", { text: "默认" }), h("th", { text: "说明" })
            )),
            h("tbody", null, propRows)
          )
        ));
      }
      tools.appendChild(card);
    });

    var transports = $("docs-mcp-transports");
    transports.replaceChildren();
    data.mcp.transports.forEach(function (t) {
      var cfg = t.id === "stdio"
        ? JSON.stringify({ mcpServers: { "academic-research": { command: t.command, args: t.args } } }, null, 2)
        : JSON.stringify({ url: t.url, method: t.method, contentType: t.content_type }, null, 2);
      transports.appendChild(h("article", { class: "cap-card" },
        h("div", { class: "cap-head" },
          h("div", null,
            h("h3", { text: t.title }),
            h("p", { class: "cap-desc muted", text: t.note || "" })
          ),
          h("div", { class: "cap-badges" }, badge(t.id, "info"))
        ),
        h("pre", { class: "doc-raw", text: cfg })
      ));
    });
    $("docs-mcp-raw").textContent = cache.mcpRaw;

    var files = $("docs-files");
    files.replaceChildren();
    data.docs.forEach(function (d) {
      var btn = h("button", { class: "btn btn-ghost btn-sm", type: "button", text: d.title + "（" + d.name + "）" });
      btn.addEventListener("click", function () {
        if (d.name === "http-api.md") { showOtherDoc(cache.httpRaw); return; }
        if (d.name === "mcp.md") { showOtherDoc(cache.mcpRaw); return; }
        api("/api/docs/" + encodeURIComponent(d.name)).then(function (res) {
          showOtherDoc(res.content || "");
        }).catch(toastError);
      });
      files.appendChild(btn);
    });
    $("docs-disclaimer").textContent = data.disclaimer || "";
    setDocTab(docsState.tab || "http");
  }

  function loadDocumentation(force) {
    if (!force && docsCache) { renderDocumentation(docsCache); return; }
    Promise.all([
      api("/api/documentation"),
      api("/api/docs/http-api.md"),
      api("/api/docs/mcp.md")
    ]).then(function (results) {
      docsCache = { meta: results[0], httpRaw: results[1].content || "", mcpRaw: results[2].content || "" };
      renderDocumentation(docsCache);
    }).catch(toastError);
  }

  Array.prototype.forEach.call(document.querySelectorAll(".subtab-btn"), function (btn) {
    btn.addEventListener("click", function () { setDocTab(btn.dataset.docTab); });
  });
  $("refresh-docs").addEventListener("click", function () { docsCache = null; loadDocumentation(true); });
  $("jump-key-management").addEventListener("click", function () { setTab("billing", true); });

  // ---------------- 统一 API Key 与多用户管理（8766 只读接口 + 8787 数据 API） ----------------

  var keyUsers = [];
  var KEY_PLAN_LABELS = { free: "免费版", trial: "体验版", standard: "标准版", professional: "专业版", institution: "机构版" };

  function loadKeys() {
    return Promise.all([api("/api/keys"), api("/api/users"), api("/api/orders"), api("/api/orders/summary")]).then(function (res) {
      renderUsers(res[1].items || []);
      renderKeys(res[0].items || []);
      renderOrders(res[2].items || [], res[3].summary || {});
      return res;
    }).catch(function (err) { toastError(err); });
  }

  function renderOrders(items, summary) {
    var tbody = $("orders-body");
    tbody.replaceChildren();
    if (!items.length) {
      tbody.appendChild(h("tr", null, h("td", { colspan: "9", text: "尚无订单" })));
    } else {
      items.forEach(function (o) {
        var revoked = o.status === "revoked";
        var action = revoked ? h("span", { class: "muted", text: "-" }) : h("button", { class: "btn btn-ghost btn-sm", type: "button", text: "撤销 Key" });
        if (!revoked) action.addEventListener("click", function () { revokeOrder(o.order_id, action); });
        tbody.appendChild(h("tr", null,
          h("td", null, h("code", { text: o.order_id || "-" })),
          h("td", { text: o.source === "payment" ? "支付回调" : "手动" }),
          h("td", { text: KEY_PLAN_LABELS[o.plan] || o.plan || "-" }),
          h("td", { text: o.amount_cents == null ? "-" : "¥" + (Number(o.amount_cents) / 100).toFixed(2) }),
          h("td", null, h("code", { text: (o.key && o.key.prefix || o.key_prefix || "-") + "…" })),
          h("td", { text: o.issued_at || "-" }),
          h("td", { text: String(o.key && o.key.use_count || 0) }),
          h("td", null, badge(o.status === "active" || o.status === "paid" ? "有效" : o.status, revoked ? "warn" : "ok")),
          h("td", null, action)
        ));
      });
    }
    var cents = Number(summary && summary.revenue_cents) || 0;
    $("orders-summary").textContent = "共 " + (summary && summary.total_orders != null ? summary.total_orders : items.length) + " 个订单，已发放 " + (summary && summary.issued_orders || 0) + " 个，累计金额 ¥" + (cents / 100).toFixed(2) + "。订单号与发放的 key 一一关联。";
  }

  function renderUsers(users) {
    keyUsers = users || [];
    var tbody = $("users-body");
    tbody.replaceChildren();
    if (!keyUsers.length) {
      tbody.appendChild(h("tr", null, h("td", { colspan: "8", text: "尚未创建用户" })));
    } else {
      keyUsers.forEach(function (u) {
        var revoked = Boolean(u.revoked_at);
        var action = revoked
          ? h("span", { class: "muted", text: "-" })
          : h("button", { class: "btn btn-ghost btn-sm", type: "button", text: "撤销用户" });
        if (!revoked) action.addEventListener("click", function () { revokeUser(u.id, u.name, action); });
        tbody.appendChild(h("tr", null,
          h("td", { text: u.name || "-" }),
          h("td", { text: u.note || "-" }),
          h("td", { text: u.created_at || "-" }),
          h("td", { text: String(u.active_key_count || 0) + " / " + String(u.key_count || 0) }),
          h("td", { text: String(u.use_count || 0) }),
          h("td", { text: u.last_used_at || "从未" }),
          h("td", null, badge(revoked ? "已撤销" : "有效", revoked ? "warn" : "ok")),
          h("td", null, action)
        ));
      });
    }
    var sel = $("key-user");
    var current = sel.value;
    sel.replaceChildren();
    keyUsers.filter(function (u) { return !u.revoked_at; }).forEach(function (u) {
      sel.appendChild(h("option", { value: u.id, text: u.name + "（有效 key " + (u.active_key_count || 0) + " 把）" }));
    });
    if (current && Array.prototype.some.call(sel.options, function (o) { return o.value === current; })) sel.value = current;
    var activeUsers = keyUsers.filter(function (u) { return !u.revoked_at; }).length;
    var totalActiveKeys = keyUsers.reduce(function (a, u) { return a + (u.active_key_count || 0); }, 0);
    $("users-summary").textContent = "共 " + keyUsers.length + " 个用户（有效 " + activeUsers + " 个），有效 key " + totalActiveKeys + " 把。每个用户可分配多把 key；撤销用户会同时撤销其名下全部有效 key（不可恢复）。";
  }

  function renderKeys(items) {
    var tbody = $("keys-body");
    tbody.replaceChildren();
    if (!items.length) {
      tbody.appendChild(h("tr", null, h("td", { colspan: "9", text: "尚未生成访问密钥" })));
    } else {
      items.forEach(function (k) {
        var revoked = Boolean(k.revoked_at);
        var action = revoked
          ? h("span", { class: "muted", text: "-" })
          : h("button", { class: "btn btn-ghost btn-sm", type: "button", text: "撤销" });
        if (!revoked) action.addEventListener("click", function () { revokeKey(k.id, k.label, action); });
        tbody.appendChild(h("tr", null,
          h("td", { text: k.user_name || "默认用户" }),
          h("td", { text: KEY_PLAN_LABELS[k.plan] || k.plan || "免费版" }),
          h("td", { text: k.label || "-" }),
          h("td", null, h("code", { text: (k.prefix || "-") + "…" })),
          h("td", { text: k.created_at || "-" }),
          h("td", { text: k.last_used_at || "从未" }),
          h("td", { text: String(k.use_count || 0) }),
          h("td", null, badge(revoked ? "已撤销" : "有效", revoked ? "warn" : "ok")),
          h("td", null, action)
        ));
      });
    }
    var active = items.filter(function (k) { return !k.revoked_at; }).length;
    $("keys-summary").textContent = "共 " + items.length + " 个密钥（有效 " + active + " 个）。套餐额度按总量、每日和每分钟限制执行。服务端仅保存哈希；明文只在生成时显示一次。";
  }

  function createUser() {
    var name = $("user-name").value.trim();
    var note = $("user-note").value.trim();
    if (!name) { toast("请填写用户名称", true); return; }
    var btn = $("create-user");
    if (btn.disabled) return;
    btn.disabled = true;
    $("user-status").textContent = "创建中…";
    api("/api/users", { method: "POST", body: { name: name, note: note } }).then(function (data) {
      $("user-name").value = "";
      $("user-note").value = "";
      $("user-status").textContent = "已创建用户：" + data.user.name;
      toast("已创建用户：" + data.user.name);
      return loadKeys();
    }).catch(function (err) {
      $("user-status").textContent = "";
      toastError(err);
    }).then(function () { btn.disabled = false; });
  }

  function revokeUser(id, name, btn) {
    if (btn) btn.disabled = true;
    api("/api/users/revoke", { method: "POST", body: { id: id } }).then(function (data) {
      toast("已撤销用户：" + (name || id) + "（同时撤销 " + (data.revoked_keys || 0) + " 把 key）");
      return loadKeys();
    }).catch(function (err) {
      if (btn) btn.disabled = false;
      toastError(err);
    });
  }

  function generateKey() {
    var label = $("key-label").value.trim();
    var userId = $("key-user").value;
    var plan = $("key-plan").value || "free";
    var orderId = $("key-order-id").value.trim();
    if (!userId) { toast("请先创建并选择一个有效用户", true); return; }
    var btn = $("generate-key");
    if (btn.disabled) return;
    btn.disabled = true;
    $("key-status").textContent = "生成中…";
    api("/api/keys", { method: "POST", body: { label: label, user_id: userId, plan: plan, order_id: orderId || undefined } }).then(function (data) {
      $("key-label").value = "";
      $("key-order-id").value = "";
      $("key-status").textContent = "已生成，请立即复制保存";
      var box = $("key-new");
      box.hidden = false;
      box.replaceChildren(
        h("strong", { text: "新 API Key（订单：" + (data.order_id || data.item.order_id || "-") + "；归属用户：" + (data.item.user_name || "-") + "；仅显示这一次）：" }),
        h("pre", { class: "doc-raw", text: data.key }),
        h("div", { class: "muted", text: "外部服务调用 8787 数据 API（/api/v1/* 与 POST /mcp；8787 默认要求 key）或 8766 只读接口时，在请求头携带：X-API-Key: <key> 或 Authorization: Bearer <key>" })
      );
      return loadKeys();
    }).catch(function (err) {
      $("key-status").textContent = "";
      toastError(err);
    }).then(function () { btn.disabled = false; });
  }

  function revokeOrder(orderId, btn) {
    if (btn) btn.disabled = true;
    api("/api/orders/revoke", { method: "POST", body: { order_id: orderId } }).then(function () {
      toast("已撤销订单对应的 key：" + orderId);
      return loadKeys();
    }).catch(function (err) {
      if (btn) btn.disabled = false;
      toastError(err);
    });
  }

  function revokeKey(id, label, btn) {
    if (btn) btn.disabled = true;
    api("/api/keys/revoke", { method: "POST", body: { id: id } }).then(function () {
      toast("已撤销：" + (label || id));
      return loadKeys();
    }).catch(function (err) {
      if (btn) btn.disabled = false;
      toastError(err);
    });
  }

  $("create-user").addEventListener("click", createUser);
  $("user-note").addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); createUser(); } });
  $("generate-key").addEventListener("click", generateKey);
  $("key-label").addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); generateKey(); } });
  $("refresh-orders").addEventListener("click", loadKeys);
  $("refresh-billing").addEventListener("click", loadKeys);

  // ---------------- 启动 ----------------

  // 静态链接（如“打开 OpenAPI JSON”）以 /api/ 开头：部署在反向代理子路径时补上前缀（后端仍收到去掉前缀的路径）。
  if (API_BASE) {
    Array.prototype.forEach.call(document.querySelectorAll('a[href^="/api/"]'), function (a) {
      a.setAttribute("href", API_BASE + a.getAttribute("href"));
    });
  }

  api("/api/me").then(function (data) {
    csrf = data.csrf_token || "";
    showApp();
  }).catch(function () { showLogin(); });
})();
