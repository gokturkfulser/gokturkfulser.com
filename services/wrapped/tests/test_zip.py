import datetime as dt
import io
import zipfile

import pytest

from app.domain import ImportError_
from app.importer import DbFilmCache
from app.sources.zipsource import ZipSource, read_zip
from tests.helpers import SYNTH_ZIP, lb_client, letterboxd_handler, make_zip, tmdb_client


def test_read_zip_only_expected_files():
    files = read_zip(make_zip(SYNTH_ZIP), max_files=50, max_uncompressed=10_000_000)
    assert set(files) == {
        "profile.csv", "diary.csv", "ratings.csv", "reviews.csv",
        "watched.csv", "watchlist.csv", "likes/films.csv",
    }  # fmt: skip
    assert files["profile.csv"][0]["username"] == "Ornek"


def test_zip_bomb_by_total_size_rejected():
    data = make_zip({"diary.csv": "a" * 5_000_000})
    with pytest.raises(ImportError_) as exc:
        read_zip(data, max_files=50, max_uncompressed=1_000_000)
    assert exc.value.code == "zip_too_large"


def test_zip_bomb_by_file_count_rejected():
    data = make_zip({f"x{i}.txt": "x" for i in range(60)})
    with pytest.raises(ImportError_) as exc:
        read_zip(data, max_files=50, max_uncompressed=10_000_000)
    assert exc.value.code == "zip_too_large"


def test_not_a_zip_rejected():
    with pytest.raises(ImportError_) as exc:
        read_zip(b"PK bozuk", max_files=50, max_uncompressed=1000)
    assert exc.value.code == "zip_invalid"


def test_lying_header_is_caught_by_read_cap(monkeypatch):
    """Başlıktaki boyuta güvenilmez: gerçek okunan bayt da sınırlanır."""
    monkeypatch.setattr("app.sources.zipsource.PER_FILE_MAX", 1000)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("diary.csv", "a" * 5000)
    with pytest.raises(ImportError_) as exc:
        read_zip(buf.getvalue(), max_files=50, max_uncompressed=10_000_000)
    assert exc.value.code == "zip_too_large"


BASLIK = "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n"


@pytest.mark.parametrize("diary", ["", BASLIK, BASLIK + "bozuk,Film,2020,https://boxd.it/a,,,,\n"])
def test_gunluk_kaydi_olmayan_zip_anlasilir_hata_verir(database, diary):
    """Canlıda görüldü: diary'si boş ZIP `internal_error` veriyordu."""
    with pytest.raises(ImportError_) as exc:
        _source([], make_zip({**SYNTH_ZIP, "diary.csv": diary})).fetch(lambda *_: None)
    assert exc.value.code == "diary_empty"


def test_fazla_sutunlu_satir_importu_dusurmez():
    satir = "2026-03-02,Film,2020,https://boxd.it/a,4,,,2026-03-01,fazla,alan\n"
    files = read_zip(
        make_zip({"diary.csv": BASLIK + satir}), max_files=50, max_uncompressed=10_000_000
    )
    assert files["diary.csv"][0]["watched date"] == "2026-03-01"


def test_bozuk_zip_girdisi_zip_invalid():
    data = bytearray(make_zip({"diary.csv": BASLIK * 300}))
    data[60] ^= 0xFF  # sıkıştırılmış veride tek bayt
    with pytest.raises(ImportError_) as exc:
        read_zip(bytes(data), max_files=50, max_uncompressed=10_000_000)
    assert exc.value.code == "zip_invalid"


def _source(calls, data=None, years=frozenset({2026}), tmdb=None, legacy=True):
    return ZipSource(
        data or make_zip(SYNTH_ZIP),
        lb_client(letterboxd_handler(calls)),
        DbFilmCache(),
        tmdb or tmdb_client(key=""),
        max_files=50,
        max_uncompressed=10_000_000,
        resolve_years=set(years),
        letterboxd_resolve=legacy,
    )


def test_zip_normalizes_everything(database):
    calls: list[str] = []
    result = _source(calls).fetch(lambda *_: None)
    assert result.username == "ornek"
    assert result.years == [2025, 2026]
    assert len(result.diary) == 3
    bir = next(d for d in result.diary if d.film.title == "Film Bir")
    assert bir.rating == 4.5 and bir.liked is True and bir.has_review
    assert not hasattr(bir, "review_text")  # yorum metni hiç okunmaz/saklanmaz
    assert bir.tags == ["yaz", "sinema"]
    assert bir.watched_date == dt.date(2026, 3, 1) and bir.logged_date == dt.date(2026, 3, 2)
    iki = next(d for d in result.diary if d.film.title == "Film Iki")
    assert iki.rewatch and iki.rating is None and iki.liked is False
    assert len(result.ratings) == 2 and len(result.likes) == 1 and len(result.watchlist) == 1


def test_zip_resolves_boxd_only_for_selected_years(database):
    calls: list[str] = []
    result = _source(calls).fetch(lambda *_: None)
    boxd = [c for c in calls if c in ("/aaa1", "/bbb2", "/ccc3")]
    assert sorted(boxd) == ["/aaa1", "/bbb2"]  # 2025 filmi çözülmedi
    eski = next(d for d in result.diary if d.film.title == "Eski Film")
    assert eski.film.slug == "boxd-ccc3"
    bir = next(d for d in result.diary if d.film.title == "Film Bir")
    assert bir.film.slug == "aaa1-slug"
    assert bir.film.tmdb_id == 1580542  # film sayfasından


def test_zip_falls_back_to_tmdb_search_when_boxd_blocked(database):
    import httpx

    def lb(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, text="forbidden")

    def tm(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"results": [{"id": 42, "title": "Film Bir", "release_date": "2020-05-01"}]},
        )

    src = ZipSource(
        make_zip(SYNTH_ZIP),
        lb_client(lb),
        DbFilmCache(),
        tmdb_client(tm),
        max_files=50,
        max_uncompressed=10_000_000,
        resolve_years={2026},
        letterboxd_resolve=True,
    )
    result = src.fetch(lambda *_: None)
    bir = next(d for d in result.diary if d.film.title == "Film Bir")
    assert bir.film.slug == "boxd-aaa1"
    assert bir.film.tmdb_id == 42
    assert bir.film.tmdb_match == "search" and bir.film.tmdb_match_confidence == 0.95


def test_zip_without_profile_is_invalid(database):
    files = {k: v for k, v in SYNTH_ZIP.items() if k != "profile.csv"}
    with pytest.raises(ImportError_) as exc:
        _source([], make_zip(files)).fetch(lambda *_: None)
    assert exc.value.code == "zip_invalid"


def test_resolution_stats_and_unresolved_count(database):
    calls: list[str] = []
    src = _source(calls)
    result = src.fetch(lambda *_: None)
    st = src.stats
    assert st["diary_films"] == 3
    assert st["boxd"] == 2  # 2026 filmleri; 2025 filmi yıl sınırı yüzünden çözülmez
    assert st["uri_cache"] == st["title_year_cache"] == st["tmdb_search"] == 0
    assert st["unresolved_diary"] == 1
    assert st["unresolved_all"] == 3  # eski film (diary) + ratings'te + watchlist'te çözülmeyenler
    assert result.diary
