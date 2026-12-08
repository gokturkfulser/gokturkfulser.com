"""oduller: kural tabanlı ödül töreni (yalnızca filmler; yönetmen/oyuncu `kisiler`de).

Ödüller SABİT SIRAYLA dağıtılır ve bir film en fazla bir ödül alır: yılın filmi → hayal kırıklığı →
en uzun yolculuk → en eski → en kısa. Ödülü alan film sonraki ödüllerde atlanır, sıradaki
aday seçilir.
- yilin_filmi: en yüksek puan; eşitlikte beğeni (beğenilen önce), sonra hot take farkı (büyük önce),
  sonra izleme tarihi (erken önce), sonra slug.
- hayal_kirikligi: en büyük negatif fark (uygun film: hot_take kümesi); begenmedigin_klasik ile
  aynı film ise bir sonraki.
- en_uzun_yolculuk / en_eski: runtime / çıkış tarihi. Eşitlikte izleme tarihi (erken), slug.
- en_kisa: yalnızca UZUN filmler (>= KISA_ESIK_DK) arasında en kısa; kısalar `kisa_filmler`de.
"""

from __future__ import annotations

from app.schemas import YearData
from app.stats import ayarlar, hot_take
from app.stats._ortak import FilmOzeti, filmler, ref, sure_turu
from app.stats.modeller import FilmOdulu, Oduller


def _odul(f: FilmOzeti, diff: float | None = None) -> FilmOdulu:
    i = f.film
    r = f.rating
    return FilmOdulu(
        film=ref(i),
        rating=round(r, 2) if r is not None else None,
        liked=f.liked,
        runtime=i.runtime,
        release_date=i.release_date,
        vote_average=i.vote_average,
        vote_count=i.vote_count,
        diff=round(diff, 2) if diff is not None else None,
        watched_date=f.first_date,
    )


def hesapla(data: YearData) -> Oduller | None:
    films = filmler(data)
    if not films:
        return None
    items, excl = hot_take.uygun(data)
    diffs = {f.film.slug: d for f, _, d in items}
    rated = [f for f in films if f.rating is not None]

    def champ_key(f: FilmOzeti) -> tuple:
        return (
            -(f.rating or 0),
            0 if f.liked else 1,
            -diffs.get(f.film.slug, float("-inf")),
            f.first_date,
            f.film.slug,
        )

    used: set[str] = set()

    def pick(cands: list[FilmOzeti], key) -> FilmOzeti | None:  # noqa: ANN001
        """Daha önce ödül almamış adaylar arasından en iyi; seçileni `used`a ekler."""
        free = [f for f in cands if f.film.slug not in used]
        if not free:
            return None
        best = min(free, key=key)
        used.add(best.film.slug)
        return best

    champion = pick(rated, champ_key)

    classics = hot_take.klasikler(items)
    classic_slug = classics[0][0].film.slug if classics else None
    neg = sorted(
        (
            i
            for i in items
            if i[2] <= -ayarlar.HOT_NOTABLE_FARK
            and i[0].film.slug != classic_slug
            and i[0].film.slug not in used
        ),
        key=lambda i: (i[2], i[0].first_date, i[0].film.slug),
    )
    disappointment = None
    if neg:
        used.add(neg[0][0].film.slug)
        disappointment = _odul(neg[0][0], neg[0][2])

    tie = lambda f: (f.first_date, f.film.slug)  # noqa: E731
    with_rt = [f for f in films if f.film.runtime]
    longest = pick(with_rt, lambda f: (-(f.film.runtime or 0), *tie(f)))
    dated = [f for f in films if f.film.release_date]
    oldest = pick(dated, lambda f: (f.film.release_date or "", *tie(f)))
    long_films = [f for f in films if sure_turu(f.film) == "long"]
    shortest = pick(long_films, lambda f: (f.film.runtime or 0, *tie(f)))

    return Oduller(
        yilin_filmi=_odul(champion, diffs.get(champion.film.slug)) if champion else None,
        hayal_kirikligi=disappointment,
        en_uzun_yolculuk=_odul(longest) if longest else None,
        en_kisa=_odul(shortest) if shortest else None,
        en_eski=_odul(oldest) if oldest else None,
        excluded={
            "unrated": len(films) - len(rated),
            "no_tmdb": sum(1 for f in films if not f.film.tmdb_enriched),
            "no_runtime": len(films) - len(with_rt),
            "short_films": sum(1 for f in films if sure_turu(f.film) == "short"),
            "no_release_date": len(films) - len(dated),
            "low_votes": excl["low_votes"],
        },
    )
