// Paylaşım kartı düzen hesapları (saf: DOM/Canvas yok, testlenir). 1080x1920 tuval; çizim kartlar.ts'te.
import { izgaraHesapla } from './mozaik-hesap.ts';

export const KART_W = 1080;
export const KART_H = 1920;
export const KENAR = 80;

export interface Kutu {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Metin genişliği ölçer (Canvas'ta ctx.measureText; testte sabit genişlikli sahte). */
export type Olcer = (metin: string) => number;

/** Sığmazsa kelimelerden satır kurar; son satır sığmazsa "…" ile kesilir. Çok uzun tek kelime harf harf bölünür. */
export function metniSar(olc: Olcer, metin: string, enFazla: number, maxSatir: number): { satirlar: string[]; kesildi: boolean } {
  const kelimeler = metin.split(/\s+/).filter(Boolean);
  const satirlar: string[] = [];
  let simdi = '';
  const kes = (m: string): string => {
    let s = m;
    while (s.length > 1 && olc(`${s}…`) > enFazla) s = s.slice(0, -1);
    return `${s}…`;
  };
  let kesildi = false;
  const bitir = (): boolean => {
    if (satirlar.length < maxSatir) {
      satirlar.push(simdi);
      return true;
    }
    return false;
  };
  for (const k of kelimeler) {
    // tek kelime satıra sığmıyorsa harf harf böl
    let parca = k;
    while (olc(parca) > enFazla && parca.length > 1) {
      let n = parca.length - 1;
      while (n > 1 && olc(parca.slice(0, n)) > enFazla) n -= 1;
      if (simdi) {
        if (!bitir()) {
          kesildi = true;
          break;
        }
        simdi = '';
      }
      simdi = parca.slice(0, n);
      parca = parca.slice(n);
      if (!bitir()) {
        kesildi = true;
        break;
      }
      simdi = '';
    }
    if (kesildi) break;
    const aday = simdi ? `${simdi} ${parca}` : parca;
    if (olc(aday) <= enFazla) {
      simdi = aday;
    } else {
      if (!bitir()) {
        kesildi = true;
        break;
      }
      simdi = parca;
    }
  }
  if (!kesildi && simdi) {
    if (satirlar.length < maxSatir) satirlar.push(simdi);
    else kesildi = true;
  }
  if (kesildi && satirlar.length > 0) satirlar[satirlar.length - 1] = kes(satirlar[satirlar.length - 1]);
  return { satirlar, kesildi };
}

/** Metin `enFazla` piksele sığana dek yazı boyutunu küçültür (alt sınıra kadar). */
export function sigan(olc: (metin: string, boyut: number) => number, metin: string, enFazla: number, baslangic: number, alt: number): number {
  let b = baslangic;
  while (b > alt && olc(metin, b) > enFazla) b -= 2;
  return b;
}

// ---------- (a) Özet ----------
export interface OzetDuzeni {
  marka: { x: number; y: number };
  kicker: { x: number; y: number };
  ad: { x: number; y: number; enFazla: number };
  hucreler: Kutu[];
  afis: Kutu | null;
  afisMetin: Kutu | null;
  alanAdi: { x: number; y: number };
  atif: Kutu;
}

const ALT_ALAN = { alanAdi: 1790, atifY: 1822 };

export function ozetDuzeni(sayiAdedi: number, afisVar: boolean): OzetDuzeni {
  const ust = 500;
  const alt = afisVar ? 1060 : 1500;
  const kol = 2;
  const satir = Math.max(1, Math.ceil(sayiAdedi / kol));
  const hucreH = Math.min(210, (alt - ust) / satir);
  const hucreW = (KART_W - 2 * KENAR) / kol;
  const hucreler: Kutu[] = [];
  for (let i = 0; i < sayiAdedi; i++) hucreler.push({ x: KENAR + (i % kol) * hucreW, y: ust + Math.floor(i / kol) * hucreH, w: hucreW, h: hucreH });
  const afis: Kutu | null = afisVar ? { x: KENAR, y: 1110, w: 380, h: 570 } : null;
  return {
    marka: { x: KENAR, y: 150 },
    kicker: { x: KENAR, y: 262 },
    ad: { x: KENAR, y: 410, enFazla: KART_W - 2 * KENAR },
    hucreler,
    afis,
    afisMetin: afis ? { x: afis.x + afis.w + 50, y: afis.y, w: KART_W - KENAR - (afis.x + afis.w + 50), h: afis.h } : null,
    alanAdi: { x: KENAR, y: ALT_ALAN.alanAdi },
    atif: { x: KENAR, y: ALT_ALAN.atifY, w: KART_W - 2 * KENAR, h: 80 },
  };
}

// ---------- (b) Mozaik + yılın renkleri ----------
export interface MozaikDuzeni {
  baslik: { x: number; y: number };
  hucreler: Kutu[];
  kol: number;
  satir: number;
  hucre: number;
  palet: Kutu;
  paletBaslik: { x: number; y: number };
  alanAdi: { x: number; y: number };
  atif: Kutu;
}

const MOZAIK_ALAN: Kutu = { x: KENAR, y: 300, w: KART_W - 2 * KENAR, h: 1150 };

export function mozaikDuzeni(n: number): MozaikDuzeni {
  const g = izgaraHesapla(n, MOZAIK_ALAN.w, MOZAIK_ALAN.h, 2);
  const genislik = g.kol * g.hucre + (g.kol - 1) * 2;
  const yukseklik = g.satir * g.hucre * 1.5 + (g.satir - 1) * 2;
  const x0 = MOZAIK_ALAN.x + (MOZAIK_ALAN.w - genislik) / 2;
  const y0 = MOZAIK_ALAN.y;
  const hucreler: Kutu[] = [];
  for (let i = 0; i < n; i++) {
    hucreler.push({ x: x0 + (i % g.kol) * (g.hucre + 2), y: y0 + Math.floor(i / g.kol) * (g.hucre * 1.5 + 2), w: g.hucre, h: g.hucre * 1.5 });
  }
  const paletY = Math.max(y0 + yukseklik + 130, 1540);
  return {
    baslik: { x: KENAR, y: 262 },
    hucreler,
    kol: g.kol,
    satir: g.satir,
    hucre: g.hucre,
    palet: { x: KENAR, y: paletY, w: KART_W - 2 * KENAR, h: 80 },
    paletBaslik: { x: KENAR, y: paletY - 24 },
    alanAdi: { x: KENAR, y: ALT_ALAN.alanAdi },
    atif: { x: KENAR, y: ALT_ALAN.atifY, w: KART_W - 2 * KENAR, h: 80 },
  };
}

// ---------- (c) Ödüller ----------
export interface OdulSatirDuzeni {
  satir: Kutu;
  afis: Kutu;
  metin: Kutu;
}

export function odulDuzeni(n: number): { baslik: { x: number; y: number }; satirlar: OdulSatirDuzeni[]; alanAdi: { x: number; y: number }; atif: Kutu } {
  const ust = 330;
  const alt = 1740;
  const sat = Math.min(300, (alt - ust) / Math.max(1, n));
  const afisH = sat - 30;
  const afisW = Math.round((afisH * 2) / 3);
  const satirlar: OdulSatirDuzeni[] = [];
  for (let i = 0; i < n; i++) {
    const y = ust + i * sat;
    const afis = { x: KENAR, y: y + 10, w: afisW, h: afisH };
    satirlar.push({
      satir: { x: KENAR, y, w: KART_W - 2 * KENAR, h: sat },
      afis,
      metin: { x: afis.x + afis.w + 40, y: y + 10, w: KART_W - KENAR - (afis.x + afis.w + 40), h: afisH },
    });
  }
  return { baslik: { x: KENAR, y: 262 }, satirlar, alanAdi: { x: KENAR, y: ALT_ALAN.alanAdi }, atif: { x: KENAR, y: ALT_ALAN.atifY, w: KART_W - 2 * KENAR, h: 80 } };
}
