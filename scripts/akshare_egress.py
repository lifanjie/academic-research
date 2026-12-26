"""Per-request Egress Pool integration for the AKShare bridge.

The bridge is deliberately a subprocess per action. This module installs a small
lease/report client into ``akshare.utils.http`` so that **each low-level HTTP
request** can use a different commercial exit IP. It does not alter request
params, headers, URLs, retry rules for business errors, or archive data.

Configuration comes from the Node bridge via environment variables:
  AKSHARE_EGRESS_ENABLED=1
  AKSHARE_EGRESS_URL=https://egress.lifanjie.cn
  AKSHARE_EGRESS_API_KEY=...
  AKSHARE_EGRESS_LEASE_JSON={"country":"CN",...}
  AKSHARE_EGRESS_POOL_TIMEOUT_MS=5000

The API key and proxy_url are never printed or included in error details.
"""

from __future__ import annotations

import json
import os
import re
import time
import http.client
import threading
import urllib.parse
from typing import Any, Callable, Mapping

DEFAULT_LEASE_REQUEST = {
    "country": "CN",
    "protocols": ["http"],
    "sources": ["commercial_list"],
    "providers": ["qingguo"],
}

_RATE_LIMIT_RE = re.compile(
    r"RATE[_\s-]?LIMIT|Push2RateLimitError|Too Many Requests|HTTP\s*429|\b429\b|"
    r"rate\s*limit|request\s*limit|请求过于频繁|访问过于频繁|操作过于频繁|访问频繁|频繁访问|限流",
    re.IGNORECASE,
)
_TIMEOUT_CLASS_MARKERS = ("Timeout", "ReadTimeout", "ConnectTimeout")
_CONNECTION_CLASS_MARKERS = (
    "ConnectionError",
    "ProxyError",
    "RemoteDisconnected",
    "ConnectionResetError",
    "ConnectionAbortedError",
    "ChunkedEncodingError",
)


class EgressPoolUnavailable(RuntimeError):
    """The commercial egress pool could not provide a lease."""

    retry_after_seconds = 0


class _EgressClient:
    def __init__(
        self,
        base_url: str,
        api_key: str,
        lease_request: Mapping[str, Any] | None = None,
        timeout_ms: int = 5000,
    ) -> None:
        self.base_url = str(base_url).rstrip("/")
        self.api_key = str(api_key)
        self.lease_request = dict(lease_request or DEFAULT_LEASE_REQUEST)
        self.timeout_s = max(0.2, min(60.0, float(timeout_ms) / 1000.0))
        try:
            base = urllib.parse.urlsplit(self.base_url)
            if (base.scheme not in ("https", "http") or not base.hostname
                    or base.username is not None or base.query or base.fragment):
                raise ValueError
            self._endpoint = (base.hostname, base.port)
        except ValueError:
            raise EgressPoolUnavailable("Egress Pool URL 无效") from None
        self._prefix = base.path
        self._transport = http.client.HTTPSConnection if base.scheme == "https" else http.client.HTTPConnection
        self._local = threading.local()
        self.last_request: dict[str, Any] | None = None
        self.lease_count = 0
        self.report_failures = 0

    def close(self) -> None:
        conn = getattr(self._local, "conn", None)
        if conn is not None:
            conn.close()
            self._local.conn = None

    def _post_json(self, path: str, payload: Mapping[str, Any]) -> Any:
        # Direct pool connection only. No environment proxies, redirects or POST replay.
        conn = getattr(self._local, "conn", None)
        if conn is None or time.monotonic() - self._local.last_used >= 4:
            self.close()
            conn = self._transport(*self._endpoint, timeout=self.timeout_s)
        try:
            conn.request("POST", self._prefix + path, json.dumps(payload).encode(), {
                "Content-Type": "application/json", "Accept": "application/json",
                "X-API-Key": self.api_key,
            })
            with conn.getresponse() as response:
                if response.status != 200:
                    error = EgressPoolUnavailable(f"Egress Pool HTTP {response.status}")
                    delay = response.getheader("Retry-After", "").strip()
                    if response.status in (429, 503) and re.fullmatch(r"[0-9]{1,6}", delay):
                        error.retry_after_seconds = int(delay)
                    raise error
                limit = 2 * 1024 * 1024
                declared = response.getheader("Content-Length", "").strip()
                if declared.isdigit() and int(declared) > limit:
                    raise ValueError("Egress Pool response too large")
                raw = response.read(limit + 1)
                if len(raw) > limit:
                    raise ValueError("Egress Pool response too large")
                result = json.loads(raw) if raw else {}
            self._local.last_used = time.monotonic()
            self._local.conn = conn
            return result
        except EgressPoolUnavailable:
            conn.close()
            raise
        except Exception as exc:
            conn.close()
            raise EgressPoolUnavailable(f"Egress Pool 请求失败：{type(exc).__name__}") from None

    def lease(self) -> dict[str, Any]:
        body = self._post_json("/v1/proxies/lease", self.lease_request)
        if not isinstance(body, dict):
            raise EgressPoolUnavailable("Egress Pool 租约响应不是 JSON 对象")
        node_id = body.get("node_id")
        proxy_url = body.get("proxy_url")
        if not isinstance(node_id, str) or not node_id or not isinstance(proxy_url, str) or not proxy_url:
            raise EgressPoolUnavailable("Egress Pool 租约响应缺少 node_id/proxy_url")
        self.lease_count += 1
        return body

    def report(
        self,
        node_id: str,
        outcome: str,
        latency_ms: float | None = None,
        detail: str | None = None,
    ) -> bool:
        payload: dict[str, Any] = {"outcome": outcome}
        if latency_ms is not None:
            payload["latency_ms"] = round(max(0.0, float(latency_ms)), 2)
        if detail:
            payload["detail"] = str(detail)[:500]
        path = "/v1/proxies/" + urllib.parse.quote(node_id, safe="") + "/report"
        try:
            self._post_json(path, payload)
        except Exception:
            self.report_failures += 1
            return False
        if self.last_request and self.last_request.get("node_id") == node_id:
            self.last_request["outcome"] = outcome
        return True

    def report_last_rate_limit(self, detail: str | None = None) -> None:
        """Backstop for a limit detected after an HTTP 200 (empty push2 data)."""

        last = self.last_request
        if not last or not last.get("node_id"):
            return
        if last.get("outcome") == "upstream_rejected":
            return
        self.report(last["node_id"], "upstream_rejected", detail=detail)

    def call(self, send: Callable[[dict[str, str]], Any]) -> Any:
        """Acquire one lease, call ``send(proxies)``, and report one outcome."""

        lease = self.lease()
        node_id = lease["node_id"]
        proxy_url = lease["proxy_url"]
        proxies = {"http": proxy_url, "https": proxy_url}
        self.last_request = {"node_id": node_id, "outcome": None}
        started = time.monotonic()
        try:
            response = send(proxies)
        except Exception as exc:
            latency_ms = (time.monotonic() - started) * 1000.0
            outcome = _classify_request_exception(exc)
            if outcome:
                # Only the class name is sent: exception text can include URLs
                # or proxy descriptors and is not needed for node health.
                self.report(node_id, outcome, latency_ms, detail=type(exc).__name__)
            else:
                self.last_request = None
            raise
        latency_ms = (time.monotonic() - started) * 1000.0
        status = getattr(response, "status_code", None)
        if status in (403, 429):
            self.report(node_id, "upstream_rejected", latency_ms, detail=f"HTTP {status}")
        elif isinstance(status, int) and 200 <= status < 500:
            self.report(node_id, "success", latency_ms)
        # 5xx is left neutral: the proxy path worked, upstream is unhealthy.
        return response


_installed_client: _EgressClient | None = None


def _truthy(value: Any) -> bool:
    return str(value or "").strip().lower() in {"1", "true", "yes", "on"}


def load_config(env: Mapping[str, str] | None = None) -> dict[str, Any] | None:
    values = os.environ if env is None else env
    if not _truthy(values.get("AKSHARE_EGRESS_ENABLED")):
        return None
    url = str(values.get("AKSHARE_EGRESS_URL") or "").strip().rstrip("/")
    api_key = str(values.get("AKSHARE_EGRESS_API_KEY") or "").strip()
    if not url or not api_key:
        raise EgressPoolUnavailable("Egress Pool 配置不完整（URL/API Key）")
    raw_lease = values.get("AKSHARE_EGRESS_LEASE_JSON") or ""
    if raw_lease:
        try:
            lease_request = json.loads(raw_lease)
        except Exception as exc:
            raise EgressPoolUnavailable("AKSHARE_EGRESS_LEASE_JSON 不是合法 JSON") from exc
        if not isinstance(lease_request, dict):
            raise EgressPoolUnavailable("AKSHARE_EGRESS_LEASE_JSON 必须是 JSON 对象")
    else:
        lease_request = dict(DEFAULT_LEASE_REQUEST)
    try:
        timeout_ms = int(str(values.get("AKSHARE_EGRESS_POOL_TIMEOUT_MS") or "5000"))
    except ValueError:
        timeout_ms = 5000
    return {
        "url": url,
        "api_key": api_key,
        "lease_request": lease_request,
        "timeout_ms": timeout_ms,
    }


def _classify_request_exception(exc: BaseException) -> str | None:
    names = [cls.__name__ for cls in type(exc).__mro__]
    joined_names = " ".join(names)
    message = f"{type(exc).__name__}: {exc}"
    if _RATE_LIMIT_RE.search(joined_names) or _RATE_LIMIT_RE.search(message):
        return "upstream_rejected"
    if any(marker in joined_names for marker in _TIMEOUT_CLASS_MARKERS):
        return "timeout"
    if any(marker in joined_names for marker in _CONNECTION_CLASS_MARKERS):
        return "connect_error"
    return None


def is_rate_limit_exception(exc: BaseException) -> bool:
    return bool(_RATE_LIMIT_RE.search(f"{type(exc).__name__}: {exc}"))


def install(http_module: Any | None = None, env: Mapping[str, str] | None = None) -> _EgressClient:
    """Install per-request leasing into AkShare's unified http module."""

    global _installed_client
    config = load_config(env)
    if config is None:
        raise EgressPoolUnavailable("AKSHARE_EGRESS_ENABLED 未开启")
    if http_module is None:
        import akshare.utils.http as http_module  # type: ignore[no-redef]
    existing = getattr(http_module, "_akshare_egress_client", None)
    if existing is not None:
        _installed_client = existing
        return existing
    if not callable(getattr(http_module, "request", None)):
        raise EgressPoolUnavailable("AKShare 1.20.81 HTTP 层缺少 request，无法接入 Egress Pool")
    if not callable(getattr(getattr(http_module, "Session", None), "request", None)):
        raise EgressPoolUnavailable("AKShare 1.20.81 HTTP 层缺少 Session.request，无法接入 Egress Pool")

    client = _EgressClient(
        config["url"],
        config["api_key"],
        config["lease_request"],
        config["timeout_ms"],
    )

    original_request = http_module.request

    def request_with_egress(method: str, url: str, **kwargs: Any) -> Any:
        return client.call(
            lambda proxies: original_request(method, url, **{**kwargs, "proxies": proxies})
        )

    http_module.request = request_with_egress

    original_session_request = http_module.Session.request

    def session_request_with_egress(self: Any, method: str, url: str, **kwargs: Any) -> Any:
        return client.call(
            lambda proxies: original_session_request(
                self, method, url, **{**kwargs, "proxies": proxies}
            )
        )

    http_module.Session.request = session_request_with_egress

    original_curl_request = getattr(http_module, "curl_request", None)
    if callable(original_curl_request):
        def curl_request_with_egress(method: str, url: str, **kwargs: Any) -> Any:
            return client.call(
                lambda proxies: original_curl_request(
                    method, url, **{**kwargs, "proxies": proxies}
                )
            )

        http_module.curl_request = curl_request_with_egress

    curl_session = getattr(http_module, "CurlSession", None)
    original_curl_session_request = getattr(curl_session, "request", None)
    if callable(original_curl_session_request):
        def curl_session_request_with_egress(self: Any, method: str, url: str, *args: Any, **kwargs: Any) -> Any:
            return client.call(
                lambda proxies: original_curl_session_request(
                    self, method, url, *args, **{**kwargs, "proxies": proxies}
                )
            )

        curl_session.request = curl_session_request_with_egress

    http_module._akshare_egress_client = client
    _installed_client = client
    return client


def get_client() -> _EgressClient | None:
    return _installed_client


def requires_egress() -> bool:
    return _truthy(os.environ.get("AKSHARE_EGRESS_ENABLED"))


def requests_get(url: str, **kwargs: Any) -> Any:
    """Direct requests.get used by the bridge's push2 helpers."""

    import requests

    client = _installed_client
    if client is None:
        if requires_egress():
            raise EgressPoolUnavailable("Egress Pool 已开启但 AKShare HTTP 层尚未安装")
        return requests.get(url, **kwargs)
    return client.call(lambda proxies: requests.get(url, **{**kwargs, "proxies": proxies}))


__all__ = [
    "EgressPoolUnavailable",
    "DEFAULT_LEASE_REQUEST",
    "install",
    "get_client",
    "load_config",
    "requests_get",
    "is_rate_limit_exception",
]
