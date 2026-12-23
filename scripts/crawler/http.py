from __future__ import annotations

import time
from dataclasses import dataclass
from datetime import datetime
from email.utils import parsedate_to_datetime
from threading import Lock
from urllib.parse import urlparse

import requests

USER_AGENT = "NotifSEU/1.0 (personal, non-commercial public notice reader)"


class SourceError(RuntimeError):
    pass


@dataclass
class FetchResponse:
    url: str
    text: str
    fetched_at: str


class PoliteHttpClient:
    def __init__(self, delay: float = 0.65, timeout: float = 15) -> None:
        self.delay = max(0.5, min(1.2, delay))
        self.timeout = timeout
        self.session = requests.Session()
        self.session.headers.update({"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"})
        self._last_request: dict[str, float] = {}
        self._lock = Lock()

    def get(self, url: str) -> FetchResponse:
        if urlparse(url).scheme != "https":
            raise SourceError(f"仅允许 HTTPS 公开页面: {url}")
        error: Exception | None = None
        for attempt in range(3):
            host = urlparse(url).netloc
            with self._lock:
                wait = self.delay - (time.monotonic() - self._last_request.get(host, 0))
            if wait > 0:
                time.sleep(wait)
            try:
                response = self.session.get(url, timeout=self.timeout, allow_redirects=True)
                with self._lock:
                    self._last_request[host] = time.monotonic()
                if response.status_code != 200:
                    raise SourceError(f"HTTP {response.status_code}")
                text = decode_html(response.content, response.encoding)
                if "<title>403</title>" in text or "<title>404</title>" in text:
                    raise SourceError("站点返回访问限制或不存在页面")
                return FetchResponse(response.url, text, datetime.now().astimezone().isoformat())
            except (requests.RequestException, SourceError) as exc:
                error = exc
                if attempt < 2:
                    time.sleep(0.8 * (2**attempt))
        raise SourceError(f"{url}: {error}")


def decode_html(content: bytes, response_encoding: str | None = None) -> str:
    head = content[:2048].lower()
    candidates: list[str] = []
    if b'charset="gb' in head or b"charset=gb" in head:
        candidates.append("gb18030")
    if b"charset" in head or response_encoding:
        candidates.append("utf-8")
    candidates.extend(["utf-8", "gb18030", response_encoding or "utf-8"])
    for encoding in candidates:
        try:
            return content.decode(encoding)
        except (UnicodeDecodeError, LookupError):
            continue
    return content.decode("utf-8", "replace")
