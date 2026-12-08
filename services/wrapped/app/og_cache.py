"""OG görselleri için disk önbelleği (poster volume'unda `og/`; yedeğe girmez, silinirse yeniden
üretilir). Bellek önbelleği yerine: yüzlerce farklı link paylaşılsa da süreç RAM'i şişmez ve
önbellek restart'ta kaybolmaz. Anahtar: (tür, id, yıl, dil) + import id'si (veri değişince
geçersiz). Dosya sayısı `max_files`'i aşınca en eski (mtime) silinir."""

from __future__ import annotations

import hashlib
import os
import threading
from pathlib import Path

_PRUNE_EVERY = 25  # bu kadar yazmada bir sayım/temizlik


def _h(*parts: object) -> str:
    return hashlib.sha256("|".join(map(str, parts)).encode()).hexdigest()


class OgDiskCache:
    def __init__(self, root: str | Path, max_files: int = 1500) -> None:
        self.root = Path(root)
        self.max_files = max_files
        self._writes = 0
        self._lock = threading.Lock()

    def _stem(self, key: tuple[str, str, int, str]) -> str:
        kind, ident, year, dil = key
        return f"{_h(kind, ident)[:20]}_{year}_{dil}"

    def get(self, key: tuple[str, str, int, str], import_id: str) -> bytes | None:
        p = self.root / f"{self._stem(key)}_{_h(import_id)[:12]}.png"
        try:
            data = p.read_bytes()
            os.utime(p)  # en son kullanılan: temizlikte son silinir
            return data
        except OSError:
            return None

    def put(self, key: tuple[str, str, int, str], import_id: str, png: bytes) -> None:
        stem = self._stem(key)
        try:
            self.root.mkdir(parents=True, exist_ok=True)
            for eski in self.root.glob(f"{stem}_*.png"):  # aynı anahtarın eski import'u
                eski.unlink(missing_ok=True)
            hedef = self.root / f"{stem}_{_h(import_id)[:12]}.png"
            tmp = hedef.with_suffix(f".{threading.get_ident()}.tmp")
            tmp.write_bytes(png)
            tmp.replace(hedef)
        except OSError:
            return  # önbellek en iyi çabadır
        with self._lock:
            self._writes += 1
            yap = self._writes % _PRUNE_EVERY == 0
        if yap:
            self.prune()

    def delete_snapshot(self, snapshot_id: str) -> None:
        for p in self.root.glob(f"{_h('z', snapshot_id)[:20]}_*.png"):
            p.unlink(missing_ok=True)

    def prune(self) -> int:
        try:
            files = sorted(self.root.glob("*.png"), key=lambda p: p.stat().st_mtime)
        except OSError:
            return 0
        fazla = len(files) - self.max_files
        n = 0
        for p in files[: max(0, fazla)]:
            p.unlink(missing_ok=True)
            n += 1
        return n

    def count(self) -> int:
        return sum(1 for _ in self.root.glob("*.png")) if self.root.exists() else 0
