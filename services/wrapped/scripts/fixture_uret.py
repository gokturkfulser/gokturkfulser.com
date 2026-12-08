"""Gercek Letterboxd HTML'inden (Faz 0) kisaltilmis, kisisel veriden arindirilmis test fixture'lari uretir.

Elle calistirilir; ciktisi tests/fixtures/ altindadir. Kullanim:
  uv run python scripts/fixture_uret.py <faz0-klasoru>
Girdi klasoru: diary-1.html, diary-3.html, film.html, watchlist-1.html ve (istege bagli)
rewatch.html (en az bir "rewatch" satiri iceren gercek diary sayfasi).
Kullanici adi 'ornek', izleme tarihleri ve viewing id'leri sentetiktir; film HTML yapisi gercektir.

`uret(kaynak, hedef)` ag kullanmaz; tests/test_fixture_uret.py bunu kayitli HTML ile kilitler.
"""

import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup


def temizle(html: str) -> BeautifulSoup:
    s = BeautifulSoup(html, "html.parser")
    for x in s.select("svg, script, template, noscript, style, link, meta"):
        x.decompose()
    return s


def _rewatch_acik(tr) -> bool:
    td = tr.select_one("td.col-rewatch")
    return td is not None and "icon-status-off" not in td.get("class", [])


def _diary(
    kaynak: Path, hedef: Path, dosya: str, ad: str, secim: list, son: bool, rewatch: bool = False
) -> None:
    s = temizle((kaynak / dosya).read_text(encoding="utf-8"))
    satirlar = s.select("tr.diary-entry-row")
    secilen = [satirlar[i] for i in secim]
    # gercek bir rewatch satiri (varsa) eklenir; secimde zaten rewatch varsa tekrar eklenmez
    rw = kaynak / "rewatch.html"
    if rewatch and not any(_rewatch_acik(t) for t in secilen) and rw.exists():
        ekstra = [
            t
            for t in temizle(rw.read_text(encoding="utf-8")).select("tr.diary-entry-row")
            if _rewatch_acik(t)
        ]
        secilen += ekstra[:1]
    govde = []
    for n, tr in enumerate(secilen):
        h = str(tr)
        h = re.sub(r"viewing:\d+", f"viewing:{9000 + n}", h)
        h = re.sub(r"viewing-id=\"\d+\"", f'viewing-id="{9000 + n}"', h)
        h = re.sub(r"diary-rating-\d+", f"diary-rating-{9000 + n}", h)
        gun = 10 + n
        h = re.sub(r"/for/\d{4}/\d\d/\d\d/", f"/for/2026/03/{gun}/", h)
        h = re.sub(r"/for/\d{4}/\d\d/", "/for/2026/03/", h)
        h = re.sub(r'(class="month"[^>]*>)\w+', r"\1Mar", h)
        h = re.sub(r'(class="daydate"[^>]*>)\d+', rf"\g<1>{gun}", h)
        govde.append(h)
    sayfalama = (
        '<div class="pagination"><div class="paginate-nextprev"><a class="previous" href="/ornek/diary/films/for/2026/">Newer</a></div>'
        '<div class="paginate-nextprev paginate-disabled"><span class="next">Older</span></div></div>'
        if son
        else '<div class="pagination"><div class="paginate-nextprev paginate-disabled"><span class="previous">Newer</span></div>'
        '<div class="paginate-nextprev"><a class="next" href="/ornek/diary/films/for/2026/page/2/">Older</a></div></div>'
    )
    _yaz(
        hedef,
        ad,
        '<!DOCTYPE html><html><body><table id="diary-table"><tbody>\n'
        + "\n".join(govde)
        + f"\n</tbody></table>{sayfalama}</body></html>\n",
    )


def _yaz(hedef: Path, ad: str, icerik: str) -> None:
    icerik = icerik.replace("gokturkfulser", "ornek")
    (hedef / ad).write_text(icerik, encoding="utf-8", newline="\n")


def uret(kaynak: Path, hedef: Path) -> list[str]:
    hedef.mkdir(parents=True, exist_ok=True)
    # Secim: puanli+yorumlu, puansiz, puanli normal satirlar (indeksler Faz 0 sayfalarindan)
    d1 = temizle((kaynak / "diary-1.html").read_text(encoding="utf-8")).select("tr.diary-entry-row")
    yorumlu = next(
        i
        for i, r in enumerate(d1)
        if "icon-status-off" not in r.select_one("td.col-review")["class"]
    )
    puansiz = next(i for i, r in enumerate(d1) if "-has-no-rating" in r["class"])
    normal = [i for i in range(len(d1)) if i not in (yorumlu, puansiz)][:2]
    _diary(
        kaynak,
        hedef,
        "diary-1.html",
        "diary_sayfa1.html",
        [yorumlu, puansiz, *normal],
        son=False,
        rewatch=True,
    )
    _diary(kaynak, hedef, "diary-3.html", "diary_son_sayfa.html", [0, 1], son=True)

    # Film sayfasi: yalniz <body ...> acilisi ve TMDB baglantisi blogu (gercek yapi)
    f = (kaynak / "film.html").read_text(encoding="utf-8")
    body = re.search(r"<body[^>]*>", f).group(0)
    tmdb = re.search(r'<p class="text-link text-footer">.*?</p>', f, re.S).group(0)
    _yaz(hedef, "film_sayfasi.html", f"<!DOCTYPE html><html>{body}\n{tmdb}\n</body></html>\n")

    # Watchlist: ilk 3 oge + sayfalama
    w = temizle((kaynak / "watchlist-1.html").read_text(encoding="utf-8"))
    ogeler = "\n".join(str(li) for li in w.select("li.griditem")[:3])
    _yaz(
        hedef,
        "watchlist_sayfa1.html",
        f'<!DOCTYPE html><html><body><ul class="grid">{ogeler}</ul>'
        '<div class="pagination"><div class="paginate-nextprev"><a class="next" href="/ornek/watchlist/page/2/">Older</a></div></div></body></html>\n',
    )
    return sorted(p.name for p in hedef.iterdir())


if __name__ == "__main__":
    out = Path(__file__).resolve().parent.parent / "tests" / "fixtures"
    print("tamam:", uret(Path(sys.argv[1]), out))
