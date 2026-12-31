// Dışa aktarılan sayfaların listesi ve dosya adları (saf, testli).
import type { Stats } from './api.ts';
import { odulSatirlari } from './ozet-veri.ts';

export type Sayfa = { slayt: number; alt: number; anahtar: string; dosya: string };

/** Slayt anahtarlarından sayfa listesi: ödüller slaytı her ödül için bir sayfaya açılır. */
export function sayfaListesi(anahtarlar: string[], st: Stats): Sayfa[] {
  const odul = odulSatirlari(st).length;
  return anahtarlar.flatMap((anahtar, slayt) => {
    const n = anahtar === 'oduller' ? odul : 1;
    return Array.from({ length: n }, (_, alt) => ({
      slayt,
      alt,
      anahtar,
      dosya: `final-cut-${st.year}-${String(slayt + 1).padStart(2, '0')}-${anahtar}${n > 1 ? `-${alt + 1}` : ''}.png`,
    }));
  });
}
