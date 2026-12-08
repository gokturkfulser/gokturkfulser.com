// Story renk teması: saf fonksiyonlar (DOM yok). Her slayt tek zemin + tek ön plan rengi alır.
//
// Kurallar:
//  - Kullanıcı slaytlarında zemin, kullanıcının yılın paletinden (çoktan aza) sırayla seçilir; ardışık iki
//    slayt aynı zemini almaz (sabit temalı komşular dahil).
//  - Ön plan: paletten zeminle kontrastı en yüksek renk. Küçük metinde >= 4.5:1, >= 24 px metinde >= 3:1.
//    Hiçbiri yetmezse en iyi adayın HSL açıklığı kaydırılır (ton/doygunluk korunur); o da yetmezse
//    #f6f3ec ya da #141210 (zeminle kontrastı yüksek olan).
//  - Üç sabit tema seti (night, velvet, riso) ritim içindir ve kullanıcı paletinden bağımsızdır.

export type Tema = {
  zemin: string;
  on: string; // ana metin
  ikincil: string; // ikincil metin (küçük metinde de >= 4.5:1)
  vurgu: string; // büyük vurgu öğeleri (>= 3:1)
};

export type SabitTema = 'night' | 'velvet' | 'riso';
export const KREM = '#f6f3ec';
export const MUREKKEP = '#141210';
export const KUCUK_ESIK = 4.5;
export const BUYUK_ESIK = 3;

/** Açılış sayfası ve palet olmayan kullanıcılar için örnek palet (5 renk). */
export const ORNEK_PALET = ['#b4532a', '#e0a73a', '#4d8a7a', '#2a4f6e', '#7a3d5c'];

export const SABIT: Record<SabitTema, Tema[]> = {
  night: [
    { zemin: '#14181c', on: '#ffffff', ikincil: '#99aabb', vurgu: '#40bcf4' },
    // ikinci sürüm: art arda iki night slaytı aynı zemini almasın diye biraz açık arduvaz; vurgu Letterboxd yeşili
    { zemin: '#1d262f', on: '#ffffff', ikincil: '#a9b9c9', vurgu: '#00e054' },
  ],
  velvet: [
    { zemin: '#1d0f12', on: '#f5e6d3', ikincil: '#d9b9a0', vurgu: '#e8b04a' },
    { zemin: '#7a1f2b', on: '#f5e6d3', ikincil: '#f0d3bc', vurgu: '#e8b04a' },
  ],
  riso: [
    { zemin: '#ff5c8a', on: '#1b1b3a', ikincil: '#1b1b3a', vurgu: '#1b1b3a' },
    { zemin: '#2f4bdb', on: '#ffffff', ikincil: '#e6e9ff', vurgu: '#ffd23f' },
  ],
};

// ---------- renk matematiği ----------
export type RGB = [number, number, number];

export function hexRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbHex([r, g, b]: RGB): string {
  return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;
}

function dogrusal(c: number): number {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}

export function aydinlik(hex: string): number {
  const [r, g, b] = hexRgb(hex);
  return 0.2126 * dogrusal(r) + 0.7152 * dogrusal(g) + 0.0722 * dogrusal(b);
}

/** WCAG kontrast oranı (1–21). */
export function kontrast(a: string, b: string): number {
  const la = aydinlik(a);
  const lb = aydinlik(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** [ton 0–360, doygunluk 0–1, açıklık 0–1] */
export function hexHsl(hex: string): [number, number, number] {
  const [r, g, b] = hexRgb(hex).map((c) => c / 255) as RGB;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  const d = mx - mn;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (mx === r) h = ((g - b) / d) % 6;
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

export function hslHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return rgbHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}

/** Ton/doygunluk korunur, açıklık zeminden uzağa kaydırılır; eşiğe ulaşan ilk renk. Ulaşamazsa null. */
export function acikligiKaydir(renk: string, zemin: string, esik: number): string | null {
  const [h, s, l0] = hexHsl(renk);
  const aciga = aydinlik(zemin) < 0.4; // koyu zemin -> açılaştır
  for (let i = 0; i <= 40; i++) {
    const l = aciga ? Math.min(1, l0 + i * 0.025) : Math.max(0, l0 - i * 0.025);
    const aday = hslHex(h, s, l);
    if (kontrast(aday, zemin) >= esik) return aday;
  }
  return null;
}

/** Zemin üzerine ön plan rengi: paletten en yüksek kontrast; yetmezse açıklık kaydırma; sonra krem/mürekkep. */
export function onPlanSec(zemin: string, palet: string[], esik = KUCUK_ESIK): string {
  const adaylar = palet.filter((c) => c.toLowerCase() !== zemin.toLowerCase());
  const sirali = [...adaylar].sort((a, b) => kontrast(b, zemin) - kontrast(a, zemin) || a.localeCompare(b));
  const en = sirali[0];
  if (en && kontrast(en, zemin) >= esik) return en.toLowerCase();
  if (en) {
    const kaydirilmis = acikligiKaydir(en, zemin, esik);
    if (kaydirilmis) return kaydirilmis;
  }
  return kontrast(KREM, zemin) >= kontrast(MUREKKEP, zemin) ? KREM : MUREKKEP;
}

/** a rengini b'ye oranla karıştırır (0 = a, 1 = b). */
export function karistir(a: string, b: string, oran: number): string {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return rgbHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * oran) as RGB);
}

/** Zemin + palet -> tam tema. ikincil: ön planı zemine biraz yaklaştırır, 4.5:1 altına inmez. */
export function temaKur(zemin: string, palet: string[]): Tema {
  const on = onPlanSec(zemin, palet);
  let ikincil = on;
  for (const oran of [0.3, 0.2, 0.1]) {
    const aday = karistir(on, zemin, oran);
    if (kontrast(aday, zemin) >= KUCUK_ESIK) {
      ikincil = aday;
      break;
    }
  }
  // vurgu: büyük öğeler için paletten, zeminle >= 3:1 olan en doygun renk; yoksa ön plan
  const vurgular = palet
    .filter((c) => kontrast(c, zemin) >= BUYUK_ESIK && c.toLowerCase() !== zemin.toLowerCase())
    .sort((a, b) => hexHsl(b)[1] - hexHsl(a)[1] || a.localeCompare(b));
  return { zemin: zemin.toLowerCase(), on, ikincil, vurgu: vurgular[0]?.toLowerCase() ?? on };
}

/**
 * Takvimde en uzun serinin hücre rengi: zeminle >= 3:1 olmalı; ayrıca en parlak etkin hücre tonuyla
 * (ön plan %80) mümkün olduğunca ayrışmalı. Adaylar: palet renkleri, bunların ton döndürülmüş hâlleri ve
 * sabit canlı renkler; ön plan renginin kendisi seçilmez (diğer hücrelerden ayırt edilemez).
 * Zemin/ön plan çifti yakınsa (kontrast < 9) ikisiyle birden 3:1 matematiksel olarak imkânsızdır; o zaman
 * zeminle >= 3:1 koşulu korunur, diğer hücrelerle ayrışma en yüksek olan seçilir.
 */
export function seriVurgusu(tema: Tema, palet: string[]): string {
  const ton = karistir(tema.zemin, tema.on, 0.8);
  const adaylar = new Set<string>(['#ff5c8a', '#ffd23f', '#40bcf4', '#00e054', '#ff7a2f', '#b583ff']);
  for (const c of palet) {
    const [h, sat, l] = hexHsl(c);
    for (const dh of [0, 150, 180, 210]) for (const dl of [0, -0.12, 0.12]) adaylar.add(hslHex((h + dh) % 360, Math.max(sat, 0.6), Math.min(0.9, Math.max(0.15, l + dl))));
  }
  const [onH, onS] = hexHsl(tema.on);
  const tonFarki = (c: string): number => {
    const [h, sat] = hexHsl(c);
    if (sat < 0.5) return -1; // soluk renk "diğer hücre" gibi görünür
    if (onS < 0.15) return 180;
    const d = Math.abs(h - onH) % 360;
    return Math.min(d, 360 - d);
  };
  let en: string | null = null;
  let enPuan = -1;
  for (const c of adaylar) {
    if (c.toLowerCase() === tema.on.toLowerCase()) continue;
    const z = kontrast(c, tema.zemin);
    const fark = tonFarki(c);
    if (z < BUYUK_ESIK || fark < 40) continue;
    const puan = Math.min(z, kontrast(c, ton) + 1.5) + Math.min(fark, 120) / 120;
    if (puan > enPuan) {
      enPuan = puan;
      en = c;
    }
  }
  if (en) return en;
  for (const c of adaylar) if (kontrast(c, tema.zemin) >= BUYUK_ESIK && c.toLowerCase() !== tema.on.toLowerCase()) return c;
  return en ?? onPlanSec(tema.zemin, [], BUYUK_ESIK);
}

// ---------- slayt dizisi için tema dağıtımı ----------
export type TemaIstegi =
  | { tur: 'kullanici'; zemin?: number } // zemin: paletin kaçıncı rengi (0 = en baskın); yoksa sırayla
  | { tur: 'sabit'; ad: SabitTema; surum?: number };

/**
 * Her slayt için tema. Kullanıcı slaytlarında sıradaki palet rengi alınır; önceki slaytın zemini ile aynıysa
 * (sabit temalı komşu dahil) bir sonrakine kayılır. Palet tek renkliyse tek renk tekrarlanır
 * (ardışıklık mümkün değil); gerçek paletler en az 3 renklidir (sunucu eşiği).
 */
export function temalariDagit(palet: string[], istekler: TemaIstegi[]): Tema[] {
  const p = palet.length > 0 ? palet : ORNEK_PALET;
  const havuz = zeminHavuzu(p);
  const sonuc: Tema[] = [];
  let imlec = 0;
  const uzak = (a: string, b: string): boolean => {
    const x = hexRgb(a);
    const y = hexRgb(b);
    return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) >= 70;
  };
  for (const i of istekler) {
    const son = sonuc.map((t) => t.zemin);
    const onceki = son[son.length - 1];
    if (i.tur === 'sabit') {
      const set = SABIT[i.ad];
      let tema = set[(i.surum ?? 0) % set.length];
      if (onceki === tema.zemin && set.length > 1) tema = set[((i.surum ?? 0) + 1) % set.length];
      sonuc.push(tema);
      continue;
    }
    const sonUc = son.slice(-3);
    let secilen: string | undefined;
    if (i.zemin !== undefined) {
      const ipucu = p[i.zemin % p.length].toLowerCase();
      if (!sonUc.includes(ipucu)) secilen = ipucu;
    }
    // sıradaki havuz rengi: son 3 slaytın zemini değil ve öncekinden belirgin uzak; olmazsa şartlar gevşer
    for (let gevsek = 0; gevsek < 3 && !secilen; gevsek++) {
      for (let k = 0; k < havuz.length; k++) {
        const aday = havuz[(imlec + k) % havuz.length];
        const yeni = gevsek >= 1 ? aday !== onceki : !sonUc.includes(aday);
        if (yeni && (gevsek >= 2 || !onceki || uzak(aday, onceki))) {
          secilen = aday;
          imlec = (imlec + k + 1) % havuz.length;
          break;
        }
      }
    }
    sonuc.push(temaKur(secilen ?? havuz[0], p));
  }
  return sonuc;
}

/**
 * Kullanıcı zemin havuzu: her palet renginin kendisi ile aynı tonun açık ve koyu türevleri (ton/doygunluk
 * korunur, açıklık 0.80 / 0.22). Sıra, ardışık seçimler birbirinden uzak olsun diye renkler ve türevler
 * arasında dönerek dizilir. Aynı hex bir kez yer alır.
 */
export function zeminHavuzu(palet: string[]): string[] {
  const turevler = palet.map((c) => {
    const [h, s, l] = hexHsl(c);
    const acik = l < 0.7 ? hslHex(h, Math.min(1, s * 0.9), 0.8) : null;
    const koyu = l > 0.3 ? hslHex(h, s, 0.22) : null;
    return [c.toLowerCase(), acik, koyu] as const;
  });
  const sonuc: string[] = [];
  for (let tur = 0; tur < 3; tur++) {
    for (let i = 0; i < turevler.length; i++) {
      const c = turevler[(i + tur) % turevler.length][tur];
      if (c && !sonuc.includes(c)) sonuc.push(c);
    }
  }
  return sonuc;
}

/** Büyük (>= 24 px) metin için tercih edilen renk; zeminle < 3:1 ise açıklığı kaydırılır, olmazsa ön plan seçilir. */
export function buyukMetinRengi(zemin: string, tercih: string, palet: string[]): string {
  if (kontrast(tercih, zemin) >= BUYUK_ESIK) return tercih.toLowerCase();
  return acikligiKaydir(tercih, zemin, BUYUK_ESIK) ?? onPlanSec(zemin, palet, BUYUK_ESIK);
}
