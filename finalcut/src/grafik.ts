// SVG grafikleri (createElementNS; renk sınıfla, style özniteliği yok) ve her biri için tablo karşılığı.
// Boyutlar viewBox birimidir; svg CSS'te kapsayıcıya sığar (.grafik).
import { s, h } from './dom.ts';
import { ayAdi, ayGun, gunHarfi } from './bicim.ts';
import { buyuk, sayi } from './metinler.ts';

const GENISLIK = 240;

/** Ekran okuyucu/klavye için tablo karşılığı. Tablo `overflow` ile kırpılamaz; bu yüzden .sr-only bir div'dedir. */
export function srTablo(baslik: string, kolonlar: string[], satirlar: (string | number)[][]): HTMLElement {
  return h(
    'div',
    { class: 'sr-only' },
    h(
      'table',
      null,
      h('caption', null, baslik),
      h('thead', null, h('tr', null, ...kolonlar.map((k) => h('th', { scope: 'col' }, k)))),
      h('tbody', null, ...satirlar.map((r) => h('tr', null, ...r.map((c) => h('td', null, String(c)))))),
    ),
  );
}

function svgKok(yukseklik: number, etiket: string): SVGElement {
  return s('svg', {
    class: 'grafik',
    viewBox: `0 0 ${GENISLIK} ${yukseklik}`,
    role: 'img',
    'aria-label': etiket,
    focusable: 'false',
  });
}

export type Sutun = { etiket: string; deger: number; vurgu?: boolean; diger?: number };

/**
 * Dikey sütun grafiği (aylar, haftanın günleri, on yıllar). Değer etiketi sütunun üstünde.
 * `diger` varsa sütunun üstüne soluk ikinci bir dilim eklenir (ör. kısa filmler); etiket toplamdır.
 */
export function sutunlar(veri: Sutun[], etiket: string): SVGElement {
  const Y = 110;
  const ustBosluk = 16;
  const altBosluk = 16;
  const yukseklik = Y - ustBosluk - altBosluk;
  const kok = svgKok(Y, etiket);
  const toplamlar = veri.map((d) => d.deger + (d.diger ?? 0));
  const max = Math.max(1, ...toplamlar);
  const kolonGenislik = GENISLIK / veri.length;
  const bar = Math.min(26, kolonGenislik * 0.62);
  const taban = Y - altBosluk;
  veri.forEach((d, i) => {
    const merkez = kolonGenislik * i + kolonGenislik / 2;
    const toplam = toplamlar[i];
    if (toplam > 0) {
      const alt = (d.deger / max) * yukseklik;
      const ust = ((d.diger ?? 0) / max) * yukseklik;
      if (d.deger > 0) {
        kok.append(
          s('rect', {
            class: d.vurgu ? 'dolgu-vurgu' : 'dolgu',
            x: merkez - bar / 2,
            y: taban - alt,
            width: bar,
            height: Math.max(2, alt),
            rx: 1.5,
          }),
        );
      }
      if (ust > 0) {
        kok.append(
          s('rect', {
            class: 'dolgu-diger',
            x: merkez - bar / 2,
            y: taban - alt - Math.max(2, ust),
            width: bar,
            height: Math.max(2, ust),
            rx: 1.5,
          }),
        );
      }
      const tepe = taban - (d.deger > 0 ? Math.max(2, alt) : 0) - (ust > 0 ? Math.max(2, ust) : 0);
      kok.append(s('text', { class: 't-deger', x: merkez, y: tepe - 3, 'text-anchor': 'middle' }, sayi(toplam)));
    } else {
      kok.append(s('rect', { class: 'dolgu-bos', x: merkez - bar / 2, y: taban - 1.5, width: bar, height: 1.5 }));
    }
    kok.append(s('text', { class: 't-etiket', x: merkez, y: Y - 3, 'text-anchor': 'middle' }, d.etiket));
  });
  return kok;
}

export type Yatay = { metin: string; deger: number; vurgu?: boolean };

/** Yatay çubuklar (toplam süre karşılaştırması). Metin çubuğun üstünde, çubuk tam genişlik oranlı. */
export function yatayCubuklar(veri: Yatay[], etiket: string): SVGElement {
  const SATIR = 26;
  const kok = svgKok(veri.length * SATIR + 2, etiket);
  const max = Math.max(1, ...veri.map((d) => d.deger));
  veri.forEach((d, i) => {
    const y = i * SATIR;
    kok.append(s('text', { class: 't-etiket', x: 0, y: y + 10 }, d.metin));
    kok.append(s('rect', { class: 'dolgu-bos', x: 0, y: y + 14, width: GENISLIK, height: 8, rx: 2 }));
    kok.append(
      s('rect', {
        class: d.vurgu ? 'dolgu-vurgu' : 'dolgu',
        x: 0,
        y: y + 14,
        width: Math.max(2, (d.deger / max) * GENISLIK),
        height: 8,
        rx: 2,
      }),
    );
  });
  return kok;
}

// ---------- takvim ısı haritası: 12 küçük ay takvimi, 3 sütun × 4 satır, her ay Pzt–Paz başlıklı ----------
// Kart genişliğini doldurur (CSS: width 100%, yükseklik sınırı ~56cqh; viewBox ölçeklenir). Harfler
// ve ay adları birimi >= 9,5 olduğundan en küçük hedef kartta (390 px) >= 14 px görünür; ölçüm
// lab/CLAUDE.md "wrapped".
const HX = 9; // gün hücresi adımı (yatay)
const HY = 7.5; // gün hücresi adımı (dikey): 6 hafta satırı sığsın
const AY_G = 7 * HX; // bir ayın genişliği
const BOSLUK_X = 10;
const AY_Y = 12 + 6 * HY + 6; // ad + 6 hafta + boşluk (gün harfleri yok: 13 px altına inen etiket kalmasın)
const HUCRE_Y0 = 14;
export const ISI_G = 3 * AY_G + 2 * BOSLUK_X;
export const ISI_Y = 4 * AY_Y - 6;

/** Film sayısı -> renk sınıfı: 1 / 2 / 3+ film (boş günler taban hücrede). */
const isiSinifi = (n: number): string => (n === 1 ? 'ha2' : n === 2 ? 'ha3' : 'ha4');

const GUN_MS = 86400000;
const ayKonum = (ay: number): { x0: number; y0: number } => ({ x0: (ay % 3) * (AY_G + BOSLUK_X), y0: Math.floor(ay / 3) * AY_Y });

/** Yılın idx. gününün hücre merkezi (viewBox birimi) ve ayı: seri çizgisi ve gün sayacı için. */
export function hucreMerkezi(yil: number, idx: number): { x: number; y: number; ay: number } {
  const d = new Date(Date.UTC(yil, 0, 1) + idx * GUN_MS);
  const ay = d.getUTCMonth();
  const kayma = (new Date(Date.UTC(yil, ay, 1)).getUTCDay() + 6) % 7;
  const k = kayma + d.getUTCDate() - 1;
  const { x0, y0 } = ayKonum(ay);
  return { x: x0 + (k % 7) * HX + (HX - 1.4) / 2, y: y0 + HUCRE_Y0 + Math.floor(k / 7) * HY + (HY - 1.2) / 2, ay };
}

/**
 * counts[i] = yılın i. günündeki film sayısı (0 = 1 Ocak). Her gün için taban hücre (.h0); film olan günlerde
 * üstte ayrıca `.ha*` hücresi (data-gun = gün sırası): animasyon yalnızca bunların opacity'sini oynar.
 */
export function isiHaritasi(yil: number, counts: number[], etiket: string): SVGElement {
  const kok = s('svg', {
    class: 'grafik isi',
    viewBox: `0 0 ${ISI_G} ${ISI_Y}`,
    role: 'img',
    'aria-label': etiket,
    focusable: 'false',
  });
  const ocak1 = Date.UTC(yil, 0, 1);
  for (let ay = 0; ay < 12; ay++) {
    const { x0, y0 } = ayKonum(ay);
    const grup = s('g', { class: 'ay', 'data-ay': ay });
    grup.append(s('text', { class: 't-ay', x: x0, y: y0 + 10 }, ayAdi(ay + 1)));
    const kayma = (new Date(Date.UTC(yil, ay, 1)).getUTCDay() + 6) % 7; // Pzt = 0
    const aktif = s('g', { class: 'aktif' });
    for (let gun = 1; gun <= ayGun(yil, ay); gun++) {
      const k = kayma + gun - 1;
      const idx = Math.round((Date.UTC(yil, ay, gun) - ocak1) / GUN_MS);
      const kare = { x: x0 + (k % 7) * HX, y: y0 + HUCRE_Y0 + Math.floor(k / 7) * HY, width: HX - 1.4, height: HY - 1.2, rx: 1 };
      grup.append(s('rect', { class: 'h0', ...kare }));
      const n = counts[idx] ?? 0;
      if (n > 0) aktif.append(s('rect', { class: isiSinifi(n), 'data-gun': idx, ...kare }));
    }
    grup.append(aktif);
    kok.append(grup);
  }
  return kok;
}

/** Isı haritasının tablo karşılığı için ay toplamları. */
export function ayToplamlari(yil: number, counts: number[]): { ay: number; film: number; gun: number }[] {
  const sonuc = Array.from({ length: 12 }, (_, i) => ({ ay: i + 1, film: 0, gun: 0 }));
  counts.forEach((n, i) => {
    const d = new Date(Date.UTC(yil, 0, 1 + i));
    const kayit = sonuc[d.getUTCMonth()];
    kayit.film += n;
    if (n > 0) kayit.gun += 1;
  });
  return sonuc;
}

// ---------- ölçekler ----------
/** log ölçekli şerit üzerinde işaretçi (obscurity). deger 0–1. */
export function olcek(oran: number, altEtiket: string, ustEtiket: string, etiket: string): SVGElement {
  const kok = svgKok(44, etiket);
  kok.append(s('rect', { class: 'dolgu-bos', x: 0, y: 14, width: GENISLIK, height: 8, rx: 4 }));
  const x = Math.min(GENISLIK, Math.max(0, oran * GENISLIK));
  kok.append(s('rect', { class: 'dolgu', x: 0, y: 14, width: Math.max(4, x), height: 8, rx: 4 }));
  kok.append(s('circle', { class: 'isaret', cx: Math.max(6, Math.min(GENISLIK - 6, x)), cy: 18, r: 7 }));
  kok.append(s('text', { class: 't-etiket', x: 0, y: 42 }, altEtiket));
  kok.append(s('text', { class: 't-etiket', x: GENISLIK, y: 42, 'text-anchor': 'end' }, ustEtiket));
  return kok;
}

/** 0–100 endeks çubuğu. */
export function endeks(deger: number, etiket: string): SVGElement {
  const kok = svgKok(26, etiket);
  kok.append(s('rect', { class: 'dolgu-bos', x: 0, y: 8, width: GENISLIK, height: 10, rx: 5 }));
  kok.append(s('rect', { class: 'dolgu-vurgu', x: 0, y: 8, width: Math.max(5, (deger / 100) * GENISLIK), height: 10, rx: 5 }));
  kok.append(s('text', { class: 't-etiket', x: 0, y: 25 }, '0'));
  kok.append(s('text', { class: 't-etiket', x: GENISLIK, y: 25, 'text-anchor': 'end' }, '100'));
  return kok;
}
