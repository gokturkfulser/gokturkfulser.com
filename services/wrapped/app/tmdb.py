"""TMDB istemcisi: film ayrıntısı (+credits) ve başlık+yıl araması. Hız sınırına saygılı."""

from __future__ import annotations

import logging
import re
import threading
import time
from collections.abc import Callable
from typing import NamedTuple

import httpx

logger = logging.getLogger(__name__)

# Başlık+yıl aramasıyla eşleşme için en düşük güven. Altı eşleşme sayılmaz (film "unmatched"
# kalır, en iyi aday + puan YearData.tmdb_unmatched'ta görünür). 0.7 = başlık tam + yıl ±1.
MIN_SEARCH_CONFIDENCE = 0.7


class SearchHit(NamedTuple):
    """Arama sonucu: (id, güven 0-1) gibi indekslenebilir; ek olarak aday başlık/yıl."""

    id: int
    score: float
    title: str = ""
    year: int | None = None


def _norm(title: str) -> str:
    return re.sub(r"[^0-9a-zçğıöşü]+", "", title.casefold())


class TmdbClient:
    """İş parçacığı güvenlidir (httpx.Client havuzu + ortak 429 soğuması): havuzdan paylaşımlı
    kullanılabilir. `delay`: her iş parçacığının isteğinden ÖNCE bekleyişi (global kilit yok);
    429'da `Retry-After` kadar (en çok 30 sn) TÜM iş parçacıkları ortak bekler, istek yeniden
    denenir (en çok 4 deneme)."""

    def __init__(
        self,
        api_key: str,
        base: str,
        delay: float,
        *,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.enabled = bool(api_key)
        self._delay = delay
        self._sleep = sleep
        self._clock = clock
        self._lock = threading.Lock()
        self._cooldown_until = 0.0
        self.requests = 0  # bu istemcinin attığı TMDB isteği sayısı (import özet logu için)
        self._client = httpx.Client(
            base_url=base.rstrip("/"),
            params={"api_key": api_key},
            timeout=20,
            transport=transport,
        )

    def close(self) -> None:
        self._client.close()

    def _wait_turn(self) -> None:
        with self._lock:
            remaining = self._cooldown_until - self._clock()
        if remaining > 0:
            self._sleep(remaining)
        if self._delay > 0:
            self._sleep(self._delay)

    @staticmethod
    def _retry_after(resp: httpx.Response, attempt: int) -> float:
        try:
            wait_s = float(resp.headers.get("retry-after", "") or 2**attempt)
        except ValueError:
            wait_s = float(2**attempt)
        return max(0.0, min(wait_s, 30.0))

    def _get(self, path: str, **params: object) -> httpx.Response:
        for attempt in range(4):
            self._wait_turn()
            self.requests += 1
            resp = self._client.get(path, params=params)
            if resp.status_code == 429:
                until = self._clock() + self._retry_after(resp, attempt)
                with self._lock:
                    self._cooldown_until = max(self._cooldown_until, until)
                continue
            return resp
        return resp

    def movie(self, tmdb_id: int) -> dict | None:
        """Yalnızca gerekli alanlar (ham yanıtın tamamı saklanmaz). Bulunamazsa None."""
        resp = self._get(f"/movie/{tmdb_id}", append_to_response="credits")
        if resp.status_code == 404:
            return None
        resp.raise_for_status()
        return trim_movie(resp.json())

    def tv(self, tmdb_id: int) -> dict | None:
        """Letterboxd'un `data-tmdb-type="tv"` verdiği kayıtlar için /tv/{id}. Bulunamazsa None."""
        resp = self._get(f"/tv/{tmdb_id}")
        if resp.status_code == 404:
            return None
        resp.raise_for_status()
        return trim_tv(resp.json())

    def details(self, tmdb_id: int, kind: str | None) -> dict | None:
        return self.tv(tmdb_id) if kind == "tv" else self.movie(tmdb_id)

    def search(self, title: str, year: int | None) -> SearchHit | None:
        """En iyi aday. Güven: başlık+yıl tam = .95, başlık tam + yıl ±1 = .7, yalnız başlık .5,
        ilk sonuç .4. Kabul eşiği `MIN_SEARCH_CONFIDENCE`; çağıran karar verir."""
        params: dict[str, object] = {"query": title}
        if year:
            params["year"] = year
        resp = self._get("/search/movie", **params)
        resp.raise_for_status()
        results = resp.json().get("results") or []
        if not results and year:
            resp = self._get("/search/movie", query=title)
            resp.raise_for_status()
            results = resp.json().get("results") or []
        if not results:
            return None
        best: SearchHit | None = None
        for r in results[:5]:
            same_title = _norm(r.get("title", "")) == _norm(title) or _norm(
                r.get("original_title", "")
            ) == _norm(title)
            ry = int((r.get("release_date") or "0000")[:4] or 0)
            if same_title and year and ry == year:
                score = 0.95
            elif same_title and year and abs(ry - year) <= 1:
                score = 0.7
            elif same_title:
                score = 0.5
            else:
                score = 0.4 if r is results[0] else 0.0
            if best is None or score > best.score:
                best = SearchHit(
                    int(r["id"]),
                    score,
                    r.get("title") or "",
                    int(ry) or None,
                )
        return best if best and best.score > 0 else None


# Kişi kayıtları: arayüz portre/kimlik için id + profile_path ister (billing ilk 10 saklanır).
PEOPLE_CAST_MAX = 10


def _kisi(c: dict) -> dict | None:
    if not c.get("id") or not c.get("name"):
        return None
    return {"id": int(c["id"]), "name": c["name"], "profile_path": c.get("profile_path") or None}


def _kisiler(items: list[dict]) -> list[dict]:
    out: list[dict] = []
    for c in items:
        k = _kisi(c)
        if k and all(k["id"] != o["id"] for o in out):
            out.append(k)
    return out


def trim_movie(raw: dict) -> dict:
    credits = raw.get("credits") or {}
    crew = credits.get("crew") or []
    cast = credits.get("cast") or []
    return {
        "title": raw.get("title"),
        "original_title": raw.get("original_title"),
        "runtime": raw.get("runtime") or None,
        "genres": [g["name"] for g in raw.get("genres") or []],
        "production_countries": [c["iso_3166_1"] for c in raw.get("production_countries") or []],
        "original_language": raw.get("original_language"),
        "popularity": raw.get("popularity"),
        "vote_average": raw.get("vote_average"),
        "vote_count": raw.get("vote_count"),
        "release_date": raw.get("release_date") or None,
        "poster_path": raw.get("poster_path"),
        "backdrop_path": raw.get("backdrop_path"),
        "directors": [c["name"] for c in crew if c.get("job") == "Director"],
        "cast": [c["name"] for c in cast[:10]],
        "director_people": _kisiler([c for c in crew if c.get("job") == "Director"]),
        "cast_people": _kisiler(cast[:PEOPLE_CAST_MAX]),
    }


def trim_tv(raw: dict) -> dict:
    """Dizi kaydını film şekline indirger (runtime = bölüm süresi; yönetmen = yaratıcı)."""
    runs = raw.get("episode_run_time") or []
    return {
        "title": raw.get("name"),
        "original_title": raw.get("original_name"),
        "runtime": (runs[0] if runs else None) or None,
        "genres": [g["name"] for g in raw.get("genres") or []],
        "production_countries": [c["iso_3166_1"] for c in raw.get("production_countries") or []],
        "original_language": raw.get("original_language"),
        "popularity": raw.get("popularity"),
        "vote_average": raw.get("vote_average"),
        "vote_count": raw.get("vote_count"),
        "release_date": raw.get("first_air_date") or None,
        "poster_path": raw.get("poster_path"),
        "backdrop_path": raw.get("backdrop_path"),
        "directors": [c["name"] for c in raw.get("created_by") or []],
        "cast": [],
        "director_people": _kisiler(raw.get("created_by") or []),
        "cast_people": [],
    }
