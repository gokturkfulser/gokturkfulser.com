// Paylaşım kartı düzen hesapları (saf: DOM/Canvas yok, testlenir). 1080x1920 tuval; çizim kartlar.ts'te.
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

// Üç kart: kenarlık/kutu yok; tam ekran tema zemini, dev rakamlar. Çizim kartlar.ts'te.
const BANT_Y = 1600;
export const ATIF_Y = 1500;

export interface Cerceve {
  marka: { x: number; y: number };
  adres: { x: number; y: number }; // sağa hizalı
  atif: Kutu;
}

const cerceve = (atifY: number): Cerceve => ({ marka: { x: KENAR, y: 130 }, adres: { x: KART_W - KENAR, y: 128 }, atif: { x: KENAR, y: atifY, w: KART_W - 2 * KENAR, h: 80 } });

// ---------- (a) Özet ----------
export interface OzetDuzeni extends Cerceve {
  ad: { x: number; y: number; enFazla: number };
  yil: { x: number; y: number };
  hucreler: Kutu[]; // 2x2 (en çok 4)
  bant: Kutu; // spektrum, kenardan kenara
}

export function ozetDuzeni(sayiAdedi: number): OzetDuzeni {
  const n = Math.min(4, Math.max(1, sayiAdedi));
  const ust = 560;
  const kol = n === 1 ? 1 : 2;
  const satir = Math.ceil(n / kol);
  const hucreH = Math.min(420, 840 / satir);
  const hucreW = (KART_W - 2 * KENAR) / kol;
  const hucreler: Kutu[] = [];
  for (let i = 0; i < n; i++) hucreler.push({ x: KENAR + (i % kol) * hucreW, y: ust + Math.floor(i / kol) * hucreH, w: hucreW, h: hucreH });
  return {
    ...cerceve(ATIF_Y),
    ad: { x: KENAR, y: 380, enFazla: KART_W - 2 * KENAR },
    yil: { x: KENAR, y: 470 },
    hucreler,
    bant: { x: 0, y: BANT_Y, w: KART_W, h: KART_H - BANT_Y },
  };
}

// ---------- (b) Renkler ----------
export interface RenklerDuzeni extends Cerceve {
  ust: { x: number; y: number };
  kelime: { x: number; y: number; enFazla: number };
  bant: Kutu;
  ornekler: Kutu[]; // 5 renk karesi
  adY: number;
  adGenislik: number;
}

export function renklerDuzeni(n: number): RenklerDuzeni {
  const adet = Math.min(5, Math.max(1, n));
  const bosluk = 20;
  const w = (KART_W - 2 * KENAR - (5 - 1) * bosluk) / 5;
  const ornekler: Kutu[] = [];
  for (let i = 0; i < adet; i++) ornekler.push({ x: KENAR + i * (w + bosluk), y: 1380, w, h: w });
  return {
    ...cerceve(1800),
    ust: { x: KENAR, y: 340 },
    kelime: { x: KENAR, y: 560, enFazla: KART_W - 2 * KENAR },
    bant: { x: 0, y: 700, w: KART_W, h: 600 },
    ornekler,
    adY: 1380 + w + 52,
    adGenislik: w + bosluk - 4,
  };
}

// ---------- (c) İlk 5 ----------
export interface Top5Duzeni extends Cerceve {
  baslik: { x: number; y: number };
  bir: Kutu;
  kucukler: Kutu[]; // 2x2
  satirlar: { no: { x: number; y: number }; ad: { x: number; y: number; enFazla: number }; puan: { x: number; y: number } }[];
}

export function top5Duzeni(n: number): Top5Duzeni {
  const adet = Math.min(5, Math.max(1, n));
  const bir: Kutu = { x: KENAR, y: 400, w: 460, h: 690 };
  const kw = 200;
  const kh = 300;
  const x0 = KART_W - KENAR - 2 * kw - 20;
  const kucukler: Kutu[] = [];
  for (let i = 0; i < Math.min(4, adet - 1); i++) kucukler.push({ x: x0 + (i % 2) * (kw + 20), y: 400 + Math.floor(i / 2) * (kh + 90), w: kw, h: kh });
  const satirlar = [];
  for (let i = 0; i < adet; i++) {
    const y = 1170 + i * 106;
    satirlar.push({ no: { x: KENAR, y: y + 60 }, ad: { x: KENAR + 90, y: y + 60, enFazla: KART_W - 2 * KENAR - 90 - 190 }, puan: { x: KART_W - KENAR, y: y + 60 } });
  }
  return { ...cerceve(1790), baslik: { x: KENAR, y: 330 }, bir, kucukler, satirlar };
}
