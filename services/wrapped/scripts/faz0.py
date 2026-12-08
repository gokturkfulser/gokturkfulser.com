"""Faz 0: Letterboxd scraping fizibilite denemesi (elle çalıştırılır, testlerde kullanılmaz).

Kullanım: uv run python scripts/faz0.py <kullanici> <yil> <cikti-klasoru>
Ham HTML cikti klasorune yazilir (repo disinda tutulmali).
"""

import sys
import time
from pathlib import Path

import httpx

UA = "gokturkfulser-wrapped/0.1 (kisisel proje; +https://gokturkfulser.com)"
BASE = "https://letterboxd.com"
istek_sayisi = 0


def al(client: httpx.Client, yol: str, cikti: Path, ad: str) -> httpx.Response:
    global istek_sayisi
    time.sleep(1.2)
    r = client.get(BASE + yol)
    istek_sayisi += 1
    cf = [h for h in r.headers if h.lower().startswith("cf-")]
    print(
        f"GET {yol} -> {r.status_code} len={len(r.text)} server={r.headers.get('server')} cf={cf}"
    )
    print(
        "  challenge?",
        r.status_code in (403, 503)
        or "Just a moment" in r.text[:3000]
        or "<title>Attention Required" in r.text,
    )
    (cikti / ad).write_text(r.text, encoding="utf-8")
    return r


def main() -> None:
    kullanici, yil, cikti = sys.argv[1], sys.argv[2], Path(sys.argv[3])
    cikti.mkdir(parents=True, exist_ok=True)
    with httpx.Client(
        headers={"User-Agent": UA, "Accept-Language": "en"}, follow_redirects=True, timeout=30
    ) as c:
        r = al(c, f"/{kullanici}/films/diary/for/{yil}/", cikti, "diary-1.html")
        for n in (2, 3):
            al(c, f"/{kullanici}/diary/films/for/{yil}/page/{n}/", cikti, f"diary-{n}.html")
        al(c, "/film/those-who-whistle-after-dark/", cikti, "film.html")
        if r.status_code != 200:
            print("DUR: 200 degil")
            return
    print("istek:", istek_sayisi)


main()
