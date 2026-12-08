// Poster bileşeni: görsel kendi servisimizden (`/posters/<tmdb_id>/<boyut>.jpg`), TMDB'ye doğrudan
// istek yok. Boyut sabit (width/height + CSS en-boy oranı) -> yerleşim kayması yok. Posteri olmayan
// film koyu kutu + başlık baş harfleri. `anlamli`: görsel tek başına anlam taşıyorsa alt = başlık;
// yanında başlık metni varsa dekoratiftir (alt="").
import { posterUrl, type FilmRef } from './api.ts';
import { h } from './dom.ts';
import { buyuk } from './metinler.ts';

const GEN = { w92: 92, w185: 185 } as const;

export function baslangicHarfleri(baslik: string): string {
  const kelimeler = baslik.split(/[\s:–—-]+/).filter((k) => /[\p{L}\p{N}]/u.test(k));
  return buyuk(kelimeler.slice(0, 2).map((k) => Array.from(k.replace(/^[^\p{L}\p{N}]+/u, ''))[0] ?? '').join(''));
}

function posterisiz(f: FilmRef, sinif: string, anlamli: boolean): HTMLElement {
  const kutu = h('div', { class: `poster posterisiz ${sinif}` }, h('span', null, baslangicHarfleri(f.title)));
  if (anlamli) {
    kutu.setAttribute('role', 'img');
    kutu.setAttribute('aria-label', f.title);
  } else {
    kutu.setAttribute('aria-hidden', 'true');
  }
  return kutu;
}

export type PosterModu = { eager?: boolean; hata?: () => void };

/** `mod.eager`: hemen yükle; `mod.hata`: yüklenemezse baş harf kutusu yerine bu çağrılır (örn. mozaikten düşür). */
export function posterKutu(f: FilmRef, boyut: 'w92' | 'w185', sinif = '', anlamli = false, mod: PosterModu = {}): HTMLElement {
  if (!f.poster_id) return posterisiz(f, sinif, anlamli);
  const img = h('img', {
    class: `poster ${sinif}`,
    src: posterUrl(f.poster_id, boyut),
    alt: anlamli ? (f.year ? `${f.title} (${f.year})` : f.title) : '',
    width: GEN[boyut],
    height: Math.round((GEN[boyut] * 3) / 2),
    loading: mod.eager ? 'eager' : 'lazy',
    decoding: 'async',
    crossorigin: 'anonymous',
  });
  // servis ya da poster yoksa: kırık görsel yerine baş harfli kutu
  img.addEventListener('error', () => (mod.hata ? mod.hata() : img.replaceWith(posterisiz(f, sinif, anlamli))), { once: true });
  return img;
}
