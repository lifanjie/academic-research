"""Offline Python harness for scripts/akshare_egress.py.

Run by test/akshare_egress.test.js. It starts a local fake Egress Pool HTTP
server and installs the module on a fake akshare.utils.http module. No external
network, no real AkShare calls, no credentials are used.
"""

import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))

import akshare_egress  # noqa: E402

RECORDS = {"lease": [], "report": [], "paths": []}
LEASE_SEQ = {"n": 0}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    connections = 0

    def setup(self):
        super().setup()
        Handler.connections += 1

    def log_message(self, fmt, *args):
        return

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(length) or b"{}")
        RECORDS["paths"].append(self.path)
        assert self.headers.get("X-API-Key") == "unit-test-key"
        if self.path.startswith(("/busy/", "/redirect/")):
            self.send_response(503 if self.path.startswith("/busy/") else 302)
            self.send_header("Retry-After", "30")
            self.send_header("Location", "/unexpected")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if self.path == "/v1/proxies/lease":
            LEASE_SEQ["n"] += 1
            RECORDS["lease"].append(body)
            node_id = f"node-{LEASE_SEQ['n']}"
            payload = {
                "node_id": node_id,
                "proxy_url": f"http://u:p@{node_id}.proxy.test:8080",
                "protocol": "http",
                "country": "CN",
                "source": "commercial_list",
                "provider": "qingguo",
                "expires_at": "2099-01-01T00:00:00Z",
            }
        elif self.path.startswith("/v1/proxies/") and self.path.endswith("/report"):
            RECORDS["report"].append((self.path, body, type(body).__name__))
            payload = {"ok": True}
        else:
            self.send_response(404)
            self.end_headers()
            return
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


class Response:
    def __init__(self, status=200):
        self.status_code = status


class Push2RateLimitError(Exception):
    pass


class ReadTimeout(Exception):
    pass


class ProxyError(Exception):
    pass


def make_fake_http(responses):
    events = []
    queue = list(responses)

    def next_response():
        if not queue:
            return Response(200)
        item = queue.pop(0)
        if isinstance(item, BaseException):
            raise item
        return item

    def request(method, url, **kwargs):
        events.append(("request", url, kwargs.get("proxies")))
        return next_response()

    class Session:
        def request(self, method, url, **kwargs):
            events.append(("session", url, kwargs.get("proxies")))
            return next_response()

    def curl_request(method, url, **kwargs):
        events.append(("curl", url, kwargs.get("proxies")))
        return next_response()

    class CurlSession:
        def request(self, method, url, *args, **kwargs):
            events.append(("curl_session", url, kwargs.get("proxies")))
            return next_response()

    http = SimpleNamespace(
        request=request,
        Session=Session,
        curl_request=curl_request,
        CurlSession=CurlSession,
    )
    return http, events


def env_for(server):
    return {
        "AKSHARE_EGRESS_ENABLED": "1",
        "AKSHARE_EGRESS_URL": f"http://127.0.0.1:{server.server_port}",
        "AKSHARE_EGRESS_API_KEY": "unit-test-key",
        "AKSHARE_EGRESS_LEASE_JSON": json.dumps(
            {"country": "CN", "providers": ["qingguo"], "protocols": ["http"]}
        ),
        "AKSHARE_EGRESS_POOL_TIMEOUT_MS": "3000",
    }


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    env = env_for(server)
    try:
        # 1) Every patched primitive gets its own lease; success is reported;
        #    proxy credentials and API key never enter the report body.
        http, events = make_fake_http([Response(200), Response(200), Response(200), Response(200)])
        client = akshare_egress.install(http, env=env)
        assert client is not None
        assert http.request("GET", "https://push2.eastmoney.com/a").status_code == 200
        assert http.Session().request("GET", "https://push2.eastmoney.com/b").status_code == 200
        assert http.curl_request("GET", "https://push2.eastmoney.com/c").status_code == 200
        assert http.CurlSession().request("GET", "https://push2.eastmoney.com/d").status_code == 200
        assert [e[0] for e in events] == ["request", "session", "curl", "curl_session"]
        assert all(e[2] for e in events), events
        assert len({e[2]["http"] for e in events}) == 4
        assert all(e[2]["http"].startswith("http://u:p@node-") for e in events)
        assert len(RECORDS["lease"]) == 4
        assert RECORDS["lease"][0]["providers"] == ["qingguo"]
        assert len(RECORDS["report"]) == 4
        assert Handler.connections == 1
        client.close()
        for prefix, status, delay in [("busy", 503, 30), ("redirect", 302, 0)]:
            probe = akshare_egress._EgressClient(
                env["AKSHARE_EGRESS_URL"] + "/" + prefix, "unit-test-key"
            )
            try:
                probe.call(lambda _: events.append("unexpected direct call"))
                raise AssertionError("pool failure must stop the request")
            except akshare_egress.EgressPoolUnavailable as exc:
                assert str(exc) == f"Egress Pool HTTP {status}"
                assert exc.retry_after_seconds == delay
            assert len(events) == 4
        assert [r[1]["outcome"] for r in RECORDS["report"]] == ["success"] * 4
        assert "unit-test-key" not in json.dumps([r[1] for r in RECORDS["report"]])
        assert "u:p@" not in json.dumps([r[1] for r in RECORDS["report"]])

        # 2) HTTP 429 and push2 rate-limit exceptions are attributed to the node.
        http2, _ = make_fake_http([Response(429), Push2RateLimitError("push2 rate limit exceeded")])
        akshare_egress.install(http2, env=env)
        assert http2.request("GET", "https://push2.eastmoney.com/a").status_code == 429
        try:
            http2.request("GET", "https://push2.eastmoney.com/b")
            raise AssertionError("expected Push2RateLimitError")
        except Push2RateLimitError:
            pass
        outcomes = [r[1]["outcome"] for r in RECORDS["report"]]
        assert outcomes[-2:] == ["upstream_rejected", "upstream_rejected"], outcomes[-4:]

        # 3) Timeout / connection failures map to their dedicated outcomes.
        http3, _ = make_fake_http([ReadTimeout("slow"), ProxyError("bad proxy")])
        akshare_egress.install(http3, env=env)
        for expected in (ReadTimeout, ProxyError):
            try:
                http3.request("GET", "https://push2.eastmoney.com/x")
                raise AssertionError("expected request failure")
            except expected:
                pass
        assert [r[1]["outcome"] for r in RECORDS["report"]][-2:] == ["timeout", "connect_error"]

        # 4) A 200 response whose parsed payload later looks like a push2 limit
        #    can be corrected by the bridge's top-level backstop.
        http4, _ = make_fake_http([Response(200)])
        client4 = akshare_egress.install(http4, env=env)
        assert http4.request("GET", "https://push2.eastmoney.com/empty").status_code == 200
        client4.report_last_rate_limit("Push2RateLimitError: data empty")
        assert RECORDS["report"][-1][1]["outcome"] == "upstream_rejected"

        # 5) Direct requests.get helper also uses the installed client.
        import requests as requests_lib
        calls = []
        original_get = requests_lib.get

        def fake_get(url, **kwargs):
            calls.append(kwargs.get("proxies"))
            return Response(200)

        requests_lib.get = fake_get
        try:
            assert akshare_egress.requests_get("https://push2.eastmoney.com/direct").status_code == 200
        finally:
            requests_lib.get = original_get
        assert calls and calls[0]["http"].startswith("http://u:p@node-")
        assert RECORDS["report"][-1][1]["outcome"] == "success"

        # 6) Real akshare.utils.http (installed 1.20.81 in this repo) is
        #    patchable, including request_with_retry(fresh_session=True).
        import akshare.utils.http as real_http
        import requests

        original_http_request = real_http.requests.request
        original_session_request = requests.Session.request
        real_calls = []

        def fake_http_request(method, url, **kwargs):
            real_calls.append(("request", kwargs.get("proxies")))
            return Response(200)

        def fake_session_request(self, method, url, **kwargs):
            real_calls.append(("session", kwargs.get("proxies")))
            rendered = requests.Response()
            rendered.status_code = 200
            rendered.url = url
            rendered._content = b"{}"
            rendered.headers["Content-Type"] = "application/json"
            return rendered

        real_http.requests.request = fake_http_request
        requests.Session.request = fake_session_request
        try:
            actual_client = akshare_egress.install(real_http, env=env)
            assert actual_client is not None
            first = real_http.get("https://push2.eastmoney.com/real-http")
            assert first.status_code == 200
            second = real_http.request_with_retry(
                "get",
                "https://push2.eastmoney.com/real-session",
                max_retries=1,
                base_delay=0,
                fresh_session=True,
            )
            assert second.status_code == 200
        finally:
            real_http.requests.request = original_http_request
            requests.Session.request = original_session_request
        assert [kind for kind, _ in real_calls] == ["request", "session"], real_calls
        assert all(proxies and proxies["http"].startswith("http://u:p@node-") for _, proxies in real_calls)

        print("akshare_egress_harness ok leases=%d reports=%d" % (
            len(RECORDS["lease"]), len(RECORDS["report"])
        ))
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
