"""Poster cache (diskte) ve renk çıkarımı.

Posterler TMDB image CDN'inden (`image.tmdb.org`) indirilir, `POSTER_DIR/<boyut>/<tmdb_id>.jpg`
olarak saklanır ve kendi servisimizden sunulur. Cache yeniden indirilebilir olduğundan yedeklenmez.
TMDB kullanım şartı: TMDB'den gelen hiçbir bilgi 6 aydan uzun cache'lenmez -> dosya
`poster_cache_days` (<180) günden eskiyse yeniden indirilir (README "TMDB şartları").
Renk algoritması `app/stats/ayarlar.py` değil burada, sabitleri `RENK_*`'tadır (poster başına
hesap; yıl düzeyi algoritma `ayarlar.py`'de).
"""

from __future__ import annotations

import colorsys
import io
import logging
import os
import threading
import time
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

import httpx
from PIL import Image, UnidentifiedImageError

logger = logging.getLogger(__name__)

BOYUTLAR = ("w92", "w185", "w500")  # w500: yalnızca dışa aktarımdaki (PNG/video) büyük posterler
PORTRE_BOYUTLAR = ("w185",)  # kişi portreleri (profile_path)
MAX_BYTES = 2 * 1024 * 1024  # w185 poster ~10-20 kB; bunun üstü şüpheli

# --- renk: poster başına ---
# Çözümleme için poster bu boyuta küçültülür (en-boy oranı korunmaz; yalnızca istatistik).
RENK_ORNEK = (48, 72)
# Çok koyu / çok açık / gri pikseller "ağırlıksız"dır (hiç sayılmaz): baskın renk, posterin
# zeminini değil rengini temsil etsin. Değerler HLS (açıklık L, doygunluk S) üzerindendir.
RENK_L_MIN = 0.12
RENK_L_MAX = 0.92
RENK_S_MIN = 0.15
# Elenmeyen piksel payı bunun altındaysa (gri/siyah-beyaz poster) tüm pikseller sayılır ve
# baskın renk `gri=True` kabul edilir (mozaikte sona gider).
RENK_MIN_PAY = 0.05
# Kovalama: her kanal 16 düzeye (4 bit); baskın renk = en kalabalık kovanın ortalaması.
RENK_PALET_N = 3
# Palet renkleri birbirine en az bu RGB (Öklid) uzaklığında olmalı.
RENK_PALET_ARALIK = 56.0


@dataclass(frozen=True)
class PosterRenk:
    dominant: str  # "#rrggbb"
    palette: list[str]  # 1..RENK_PALET_N
    hue: float  # 0-360 (baskın renk)
    lightness: float  # 0-1
    saturation: float  # 0-1
    gray: bool  # baskın renk gri/koyu/açık havuzdan (renkli piksel yok)


def _hex(rgb: tuple[float, float, float]) -> str:
    return "#{:02x}{:02x}{:02x}".format(*(max(0, min(255, round(c))) for c in rgb))


def renk_cikar(data: bytes) -> PosterRenk:
    """Poster baytlarından baskın renk + 3'lü palet. Açılamayan görselde ValueError."""
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
        im = im.convert("RGB").resize(RENK_ORNEK, Image.Resampling.BILINEAR)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("poster açılamadı") from exc
    pixels = list(im.get_flattened_data())

    def uygun(p: tuple[int, int, int]) -> bool:
        _h, ll, ss = colorsys.rgb_to_hls(p[0] / 255, p[1] / 255, p[2] / 255)
        return RENK_L_MIN <= ll <= RENK_L_MAX and ss >= RENK_S_MIN

    secilen = [p for p in pixels if uygun(p)]
    gri = len(secilen) < RENK_MIN_PAY * len(pixels)
    if gri:
        secilen = pixels
    kovalar: dict[tuple[int, int, int], list[tuple[int, int, int]]] = defaultdict(list)
    for p in secilen:
        kovalar[(p[0] >> 4, p[1] >> 4, p[2] >> 4)].append(p)

    def ortalama(ps: list[tuple[int, int, int]]) -> tuple[float, float, float]:
        n = len(ps)
        return (sum(p[0] for p in ps) / n, sum(p[1] for p in ps) / n, sum(p[2] for p in ps) / n)

    # kalabalıktan seyreğe; eşitlikte kova anahtarı (deterministik)
    sirali = sorted(kovalar.items(), key=lambda kv: (-len(kv[1]), kv[0]))
    palet: list[tuple[float, float, float]] = []
    for _anahtar, ps in sirali:
        renk = ortalama(ps)
        if all(
            sum((a - b) ** 2 for a, b in zip(renk, onceki, strict=True)) ** 0.5 >= RENK_PALET_ARALIK
            for onceki in palet
        ):
            palet.append(renk)
        if len(palet) == RENK_PALET_N:
            break
    dom = palet[0]
    h, ll, ss = colorsys.rgb_to_hls(dom[0] / 255, dom[1] / 255, dom[2] / 255)
    return PosterRenk(
        dominant=_hex(dom),
        palette=[_hex(c) for c in palet],
        hue=round(h * 360, 1),
        lightness=round(ll, 3),
        saturation=round(ss, 3),
        gray=gri,
    )


class PosterStore:
    """Disk cache + CDN indirici. `base`: `https://image.tmdb.org/t/p`."""

    boyutlar: tuple[str, ...] = BOYUTLAR

    def __init__(
        self,
        root: str,
        base: str,
        *,
        max_age_days: float = 150,
        transport: httpx.BaseTransport | None = None,
        user_agent: str = "gokturkfulser-wrapped/0.1",
    ) -> None:
        self.root = Path(root)
        self._base = base.rstrip("/")
        self._max_age = max_age_days * 86400
        self._client = httpx.Client(
            timeout=20, transport=transport, headers={"User-Agent": user_agent}
        )

    def close(self) -> None:
        self._client.close()

    def path(self, boyut: str, tmdb_id: int) -> Path:
        return self.root / boyut / f"{int(tmdb_id)}.jpg"

    def varsa(self, boyut: str, tmdb_id: int) -> Path | None:
        """Cache'te taze dosya varsa yolu (ağ yok; OG gibi hafif yollar için), yoksa None."""
        p = self.path(boyut, tmdb_id)
        return p if self._taze(p) else None

    def _taze(self, p: Path) -> bool:
        try:
            return time.time() - p.stat().st_mtime < self._max_age
        except OSError:
            return False

    def al(self, boyut: str, tmdb_id: int, poster_path: str) -> Path | None:
        """Cache'te taze dosya varsa onu, yoksa indirip yazar; indirilemezse None."""
        if boyut not in self.boyutlar:
            raise ValueError(boyut)
        hedef = self.path(boyut, tmdb_id)
        if self._taze(hedef):
            return hedef
        try:
            resp = self._client.get(f"{self._base}/{boyut}{poster_path}")
        except httpx.HTTPError:
            logger.warning("poster indirilemedi", extra={"tmdb_id": tmdb_id, "boyut": boyut})
            return None  # bayat (>6 ay) kopya sunulmaz: TMDB şartı
        if resp.status_code != 200 or not resp.content or len(resp.content) > MAX_BYTES:
            logger.warning(
                "poster yanıtı geçersiz",
                extra={"tmdb_id": tmdb_id, "boyut": boyut, "status": resp.status_code},
            )
            return None
        try:
            with Image.open(io.BytesIO(resp.content)) as im:
                if im.format != "JPEG":
                    return None
        except UnidentifiedImageError, OSError:
            return None
        hedef.parent.mkdir(parents=True, exist_ok=True)
        tmp = hedef.with_suffix(f".{os.getpid()}.{threading.get_ident()}.tmp")
        tmp.write_bytes(resp.content)
        tmp.replace(hedef)
        return hedef

    def purge(self, older_than_days: float) -> int:
        """Bu günden eski poster dosyalarını siler (TMDB 6 ay kuralı); silinen sayısı."""
        cut = time.time() - older_than_days * 86400
        n = 0
        for p in self.root.glob("*/*.jpg"):
            try:
                if p.stat().st_mtime < cut:
                    p.unlink()
                    n += 1
            except OSError:
                continue
        return n

    def boyut_toplami(self) -> tuple[int, int]:
        """(dosya sayısı, toplam bayt); raporlama için."""
        n = b = 0
        for p in self.root.glob("*/*.jpg"):
            n += 1
            b += p.stat().st_size
        return n, b


class PortreStore(PosterStore):
    """Kişi portreleri: aynı kurallar (disk cache, 150 gün tazelik, JPEG doğrulama), ayrı kök.

    `POSTER_DIR/people/<boyut>/<tmdb_person_id>.jpg` (poster volume'ünde; yedeksiz). Kök
    `PosterStore.root`'tan ayrı olduğundan posterin `*/*.jpg` taraması portrelere dokunmaz.
    """

    boyutlar = PORTRE_BOYUTLAR

    def __init__(self, poster_root: str, base: str, **kw: object) -> None:
        super().__init__(str(Path(poster_root) / "people"), base, **kw)  # type: ignore[arg-type]
