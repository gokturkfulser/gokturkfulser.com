"""IP başına basit kayan pencere sınırı (bellekte; tek süreç)."""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request


class RateLimiter:
    def __init__(self, count: int, window: int) -> None:
        self.count = count
        self.window = window
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            q = self._hits[key]
            while q and now - q[0] > self.window:
                q.popleft()
            if len(q) >= self.count:
                retry = int(self.window - (now - q[0])) + 1
                raise HTTPException(
                    429, detail={"code": "rate_limited"}, headers={"Retry-After": str(retry)}
                )
            q.append(now)


def client_ip(request: Request) -> str:
    """Cloudflare tunnel + Traefik arkasında gerçek IP: CF-Connecting-IP, sonra X-Forwarded-For."""
    cf = request.headers.get("cf-connecting-ip")
    if cf:
        return cf.strip()
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"
