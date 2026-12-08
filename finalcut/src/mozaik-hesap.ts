// Poster mozaiği ızgara hesabı (DOM'suz, test edilir). Posterler 2:3 kalır; verilen alana (genişlik ×
// yükseklik, px) n poster için hücre genişliğini en büyük yapan sütun sayısı seçilir. Eşitlikte
// daha az boş hücre, sonra daha az sütun.
export type Izgara = { kol: number; satir: number; hucre: number };

export const POSTER_ORAN = 2 / 3; // genişlik / yükseklik

export function izgaraHesapla(n: number, genislik: number, yukseklik: number, bosluk = 1): Izgara {
  if (n <= 0 || genislik <= 0 || yukseklik <= 0) return { kol: 1, satir: 1, hucre: 0 };
  let en: Izgara = { kol: 1, satir: n, hucre: -1 };
  let enBos = Infinity;
  for (let kol = 1; kol <= n; kol++) {
    const satir = Math.ceil(n / kol);
    const hucre = Math.min((genislik - (kol - 1) * bosluk) / kol, ((yukseklik - (satir - 1) * bosluk) / satir) * POSTER_ORAN);
    const bos = kol * satir - n;
    if (hucre > en.hucre + 1e-9 || (Math.abs(hucre - en.hucre) <= 1e-9 && bos < enBos)) {
      en = { kol, satir, hucre };
      enBos = bos;
    }
  }
  return en;
}
