// Posterlerin baskın renklerini renk sırasına dizer (spektrum şeritleri). Saf fonksiyonlar, testli.
// Sıra: renkli filmler ton (hue) 15°'lik kovalarda, kova içinde açıklığa göre; gri/renksiz sona, açıklığa göre.
import { hexHsl } from './tema.ts';

export type Renkli = { color: string | null };

const KOVA_DERECE = 15;
const GRI_DOYGUNLUK = 0.14;

function gridir(hex: string): boolean {
  const [, s, l] = hexHsl(hex);
  return s < GRI_DOYGUNLUK || l < 0.08 || l > 0.94;
}

/** Rengi olmayanlar elenir; geri kalanlar spektrum sırasında döner. Sıralama kararlıdır (eşitlikte girdi sırası). */
export function spektrumSirala<T extends Renkli>(filmler: readonly T[]): (T & { color: string })[] {
  const renkli = filmler.filter((f): f is T & { color: string } => !!f.color && /^#[0-9a-fA-F]{6}$/.test(f.color));
  const anahtar = (f: { color: string }): [number, number, number] => {
    const [h, , l] = hexHsl(f.color);
    if (gridir(f.color)) return [1, 0, l];
    // kırmızılar iki uçta bölünmesin: 345° ve sonrası başa alınır
    const kaydirilmis = (h + 15) % 360;
    return [0, Math.floor(kaydirilmis / KOVA_DERECE), l];
  };
  return renkli
    .map((f, i) => ({ f, i, k: anahtar(f) }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2] || a.i - b.i)
    .map((x) => x.f);
}

/** En çok n şerit: fazlası eşit aralıklı örneklenir (sıra korunur). */
export function seritSec<T>(sirali: readonly T[], n: number): T[] {
  if (sirali.length <= n) return [...sirali];
  return Array.from({ length: n }, (_, i) => sirali[Math.floor(((i + 0.5) * sirali.length) / n)]);
}
