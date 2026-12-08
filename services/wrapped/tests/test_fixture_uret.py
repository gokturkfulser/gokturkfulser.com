"""Fixture üreticisinin ağsız kısmını kilitler: kayıtlı HTML -> arındırılmış fixture.

Girdi, repodaki fixture'lardan türetilen sahte bir "Faz 0 klasörü"dür (kişisel kullanıcı adı
eklenir); üretici bunu 'ornek'e çevirmeli, viewing id'lerini sentetikleştirmeli ve yine
ayrıştırılabilir HTML üretmelidir. Letterboxd'a istek atılmaz.
"""

import importlib.util
from pathlib import Path

from app.letterboxd import parse_diary_page, parse_film_page, parse_watchlist_page
from tests.helpers import FIX, fixture

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "fixture_uret.py"


def _load():
    spec = importlib.util.spec_from_file_location("fixture_uret", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _kaynak(tmp_path: Path) -> Path:
    src = tmp_path / "faz0"
    src.mkdir()
    kisisel = lambda ad: fixture(ad).replace("ornek", "gokturkfulser")  # noqa: E731
    (src / "diary-1.html").write_text(kisisel("diary_sayfa1.html"), encoding="utf-8")
    (src / "rewatch.html").write_text(kisisel("diary_sayfa1.html"), encoding="utf-8")
    (src / "diary-3.html").write_text(kisisel("diary_son_sayfa.html"), encoding="utf-8")
    (src / "film.html").write_text(kisisel("film_sayfasi.html"), encoding="utf-8")
    (src / "watchlist-1.html").write_text(kisisel("watchlist_sayfa1.html"), encoding="utf-8")
    return src


def test_generator_sanitizes_and_output_parses(tmp_path):
    out = tmp_path / "cikti"
    names = _load().uret(_kaynak(tmp_path), out)
    assert names == sorted(
        ["diary_sayfa1.html", "diary_son_sayfa.html", "film_sayfasi.html", "watchlist_sayfa1.html"]
    )
    for n in names:
        text = (out / n).read_text(encoding="utf-8")
        assert "gokturkfulser" not in text  # kullanıcı adı arındırıldı
    first = parse_diary_page((out / "diary_sayfa1.html").read_text(encoding="utf-8"))
    last = parse_diary_page((out / "diary_son_sayfa.html").read_text(encoding="utf-8"))
    assert first.has_next and not last.has_next
    assert len(first.entries) >= 4 and len(last.entries) == 2
    assert any(e.rewatch for e in first.entries)  # gerçek rewatch satırı korunur
    assert any(e.has_review for e in first.entries) and any(e.rating is None for e in first.entries)
    assert all(e.watched_date.year == 2026 for e in first.entries)
    assert parse_film_page((out / "film_sayfasi.html").read_text(encoding="utf-8")) == (
        1580542,
        "movie",
    )
    wl = parse_watchlist_page((out / "watchlist_sayfa1.html").read_text(encoding="utf-8"))
    assert len(wl.items) == 3 and wl.has_next


def test_saved_fixtures_are_sanitized():
    """Repodaki fixture'larda kişisel kullanıcı adı ve gerçek viewing id'leri yok."""
    for p in FIX.glob("*.html"):
        text = p.read_text(encoding="utf-8")
        assert "gokturkfulser" not in text, p.name
        assert "gokturk" not in text.lower(), p.name
