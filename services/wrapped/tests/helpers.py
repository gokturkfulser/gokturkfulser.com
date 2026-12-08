"""Test yardımcıları: sahte Letterboxd/TMDB taşıyıcıları ve sentetik ZIP üretici."""

import io
import zipfile
from pathlib import Path

import httpx

from app.config import Settings
from app.letterboxd import LetterboxdClient
from app.tmdb import TmdbClient

FIX = Path(__file__).parent / "fixtures"


def fixture(name: str) -> str:
    return (FIX / name).read_text(encoding="utf-8")


def letterboxd_handler(calls: list[str], *, diary_status: int = 200):
    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        calls.append(path)
        if request.url.host == "boxd.it":
            return httpx.Response(
                301, headers={"location": f"https://letterboxd.com/film/{path.strip('/')}-slug/"}
            )
        if "/diary/films/for/" in path:
            if diary_status != 200:
                return httpx.Response(
                    diary_status, text="<html><title>Just a moment...</title></html>"
                )
            if path.endswith("/page/2/"):
                return httpx.Response(200, text=fixture("diary_son_sayfa.html"))
            return httpx.Response(200, text=fixture("diary_sayfa1.html"))
        if path.startswith("/film/"):
            return httpx.Response(200, text=fixture("film_sayfasi.html"))
        if "/watchlist/" in path:
            if path.endswith("/page/2/"):
                return httpx.Response(200, text="<html><body></body></html>")
            return httpx.Response(200, text=fixture("watchlist_sayfa1.html"))
        return httpx.Response(404, text="yok")

    return handler


def lb_client(handler, gate=None) -> LetterboxdClient:
    return LetterboxdClient(
        "https://letterboxd.com",
        "test",
        0,
        transport=httpx.MockTransport(handler),
        sleep=lambda _: None,
        gate=gate,
    )


def tmdb_client(handler=None, key: str = "k") -> TmdbClient:
    transport = httpx.MockTransport(handler) if handler else None
    return TmdbClient(key, "https://tmdb.test/3", 0, transport=transport, sleep=lambda _: None)


def settings(**kw) -> Settings:
    base = dict(data_dir="x", worker_enabled=False, scrape_delay=0, tmdb_api_key="")
    return Settings(**(base | kw))


def make_zip(files: dict[str, str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, text in files.items():
            zf.writestr(name, text)
    return buf.getvalue()


SYNTH_ZIP = {
    "profile.csv": "Date Joined,Username,Given Name,Family Name,Email Address,Location,"
    "Website,Bio,Pronoun,Favorite Films\n"
    "2020-01-01,Ornek,A,B,a@example.com,,,,,\n",
    "diary.csv": "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n"
    '2026-03-02,Film Bir,2020,https://boxd.it/aaa1,4.5,,"yaz, sinema",2026-03-01\n'
    "2026-03-12,Film Iki,2019,https://boxd.it/bbb2,,Yes,,2026-03-10\n"
    "2025-05-05,Eski Film,2000,https://boxd.it/ccc3,3,,,2025-05-04\n",
    "ratings.csv": "Date,Name,Year,Letterboxd URI,Rating\n"
    "2026-03-02,Film Bir,2020,https://boxd.it/aaa1,4.5\n"
    "2024-01-01,Baska Film,1999,https://boxd.it/ddd4,2\n",
    "reviews.csv": "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Review,Tags,Watched Date\n"
    "2026-03-02,Film Bir,2020,https://boxd.it/aaa1,4.5,,Cok guzeldi,,2026-03-01\n",
    "watched.csv": "Date,Name,Year,Letterboxd URI\n2026-03-02,Film Bir,2020,https://boxd.it/aaa1\n",
    "watchlist.csv": "Date,Name,Year,Letterboxd URI\n2026-02-01,Izlenecek,2024,https://boxd.it/eee5\n",
    "likes/films.csv": "Date,Name,Year,Letterboxd URI\n2026-03-02,Film Bir,2020,https://boxd.it/aaa1\n",
    "alakasiz/notlar.txt": "okunmamali",
}


def tmdb_search_handler(
    calls: list[str] | None = None, *, year_offset: int = 0, hit_id: int = 1580542
):
    """Sahte TMDB: arama başlık+yıl (isteğe bağlı yıl kayması) ile hit_id döner; /movie/{id} ve
    /tv/{id} ayrıntı verir."""

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if calls is not None:
            calls.append(path)
        if path.endswith("/search/movie"):
            q = request.url.params["query"]
            y = int(request.url.params.get("year", "2026")) + year_offset
            return httpx.Response(
                200, json={"results": [{"id": hit_id, "title": q, "release_date": f"{y}-01-01"}]}
            )
        if "/movie/" in path or "/tv/" in path:
            return httpx.Response(
                200,
                json={
                    "title": "X", "name": "X", "runtime": 100, "genres": [{"name": "Drama"}],
                    "credits": {"crew": [{"job": "Director", "name": "Yon"}], "cast": []},
                },
            )  # fmt: skip
        return httpx.Response(404, json={})

    return handler
