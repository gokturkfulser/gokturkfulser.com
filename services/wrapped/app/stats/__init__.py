"""İstatistik motoru: SAF fonksiyonlar (DB/ağ yok). Girdi `YearData`, çıktı `Stats`.

Sunucu kullanıcıya gösterilecek metin ÜRETMEZ: yalnızca sayı ve anahtar döner; cümleyi arayüz kurar.
Her metrik yeterli veri yoksa `None` döner (eşikler `ayarlar.py`); hesaba katılmayan kayıtlar her
metrikte `excluded` sözlüğünde sayı olarak raporlanır.
"""

from app.schemas import YearData
from app.stats import (
    en_uzun_seri,
    en_yogun_hafta,
    favoriler,
    heatmap,
    hot_take,
    jenerik,
    kisa_filmler,
    kisiler,
    maraton_gunleri,
    mevsimsellik,
    obscurity,
    oduller,
    poster_mozaik,
    sinema_yasi,
    toplam_sure,
    ulkeler,
    yilin_paleti,
)
from app.stats.modeller import Stats


def compute(data: YearData) -> Stats:
    films = {d.film.slug for d in data.diary}
    return Stats(
        username=data.username,
        year=data.year,
        entries=len(data.diary),
        unique_films=len(films),
        enriched_films=len({d.film.slug for d in data.diary if d.film.tmdb_enriched}),
        heatmap=heatmap.hesapla(data),
        en_uzun_seri=en_uzun_seri.hesapla(data),
        en_yogun_hafta=en_yogun_hafta.hesapla(data),
        maraton_gunleri=maraton_gunleri.hesapla(data),
        toplam_sure=toplam_sure.hesapla(data),
        mevsimsellik=mevsimsellik.hesapla(data),
        hot_take=hot_take.hesapla(data),
        obscurity=obscurity.hesapla(data),
        sinema_yasi=sinema_yasi.hesapla(data),
        ulkeler=ulkeler.hesapla_ulkeler(data),
        diller=ulkeler.hesapla_diller(data),
        kisa_filmler=kisa_filmler.hesapla(data),
        kisiler=kisiler.hesapla(data),
        oduller=oduller.hesapla(data),
        poster_mozaik=poster_mozaik.hesapla(data),
        yilin_paleti=yilin_paleti.hesapla(data),
        favoriler=favoriler.hesapla(data),
        yil_cikanlar=favoriler.hesapla_cikanlar(data),
        jenerik=jenerik.hesapla(data),
    )
