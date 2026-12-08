// Paylaşım kartları: 1080x1920 PNG, Canvas 2D ile DOĞRUDAN çizilir (ekran görüntüsü / html-to-image yok; CSP uyumlu).
// Yazı tipleri FontFace ile yüklenir ve document.fonts.ready beklenir; posterler kendi servisimizden
// crossorigin="anonymous" (servis CORS'u finalcut origin'ine izin verir) -> tuval kirlenmez, toBlob çalışır.
import cormorantLatin from '@fontsource/cormorant/files/cormorant-latin-500-normal.woff2?url';
import cormorantExt from '@fontsource/cormorant/files/cormorant-latin-ext-500-normal.woff2?url';
import hankenLatin400 from '@fontsource/hanken-grotesk/files/hanken-grotesk-latin-400-normal.woff2?url';
import hankenExt400 from '@fontsource/hanken-grotesk/files/hanken-grotesk-latin-ext-400-normal.woff2?url';
import hankenLatin600 from '@fontsource/hanken-grotesk/files/hanken-grotesk-latin-600-normal.woff2?url';
import hankenExt600 from '@fontsource/hanken-grotesk/files/hanken-grotesk-latin-ext-600-normal.woff2?url';
import { posterUrl, type Stats } from './api.ts';
import { KART_H, KART_W, KENAR, metniSar, mozaikDuzeni, odulDuzeni, ozetDuzeni, sigan, type Kutu } from './kart-duzen.ts';
import { buyuk, t, tn } from './metinler.ts';
import { filmAdi, odulSatirlari, ozetSayilari } from './ozet-veri.ts';

export type KartTuru = 'ozet' | 'mozaik' | 'oduller';
export const KART_TURLERI: KartTuru[] = ['ozet', 'mozaik', 'oduller'];

const BAS = '"FC Cormorant", Georgia, serif';
const MET = '"FC Hanken", system-ui, sans-serif';
const ARKA = '#0b0c0e';
const METIN = '#ece8e1';
const SOLUK = '#c9c3b8';
const TURKUAZ = '#4fd1d9';
const TURUNCU = '#ff8a3d';

const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';

let yazilar: Promise<void> | null = null;

/** Yazı tiplerini FontFace ile yükler (tek sefer) ve document.fonts.ready'yi bekler. */
export function yazilariYukle(): Promise<void> {
  yazilar ??= (async () => {
    const tanim: [string, string, string, string][] = [
      ['FC Cormorant', cormorantLatin, '500', LATIN],
      ['FC Cormorant', cormorantExt, '500', LATIN_EXT],
      ['FC Hanken', hankenLatin400, '400', LATIN],
      ['FC Hanken', hankenExt400, '400', LATIN_EXT],
      ['FC Hanken', hankenLatin600, '600', LATIN],
      ['FC Hanken', hankenExt600, '600', LATIN_EXT],
    ];
    const yuzler = tanim.map(([aile, url, agirlik, aralik]) => new FontFace(aile, `url(${url}) format('woff2')`, { weight: agirlik, unicodeRange: aralik }));
    await Promise.all(yuzler.map((f) => f.load()));
    for (const f of yuzler) document.fonts.add(f);
    await document.fonts.ready;
  })().catch((e) => {
    yazilar = null;
    throw e;
  });
  return yazilar;
}

const resimler = new Map<string, Promise<HTMLImageElement | null>>();

function resimYukle(url: string): Promise<HTMLImageElement | null> {
  let p = resimler.get(url);
  if (!p) {
    p = new Promise((coz) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => coz(img);
      img.onerror = () => coz(null);
      img.src = url;
    });
    resimler.set(url, p);
  }
  return p;
}

const afisYukle = (id: number | null | undefined, boyut: 'w92' | 'w185'): Promise<HTMLImageElement | null> => (id ? resimYukle(posterUrl(id, boyut)) : Promise.resolve(null));

type Ctx = CanvasRenderingContext2D;

function yaz(ctx: Ctx, metin: string, x: number, y: number, font: string, renk: string, hiza: CanvasTextAlign = 'left'): void {
  ctx.font = font;
  ctx.fillStyle = renk;
  ctx.textAlign = hiza;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(metin, x, y);
}

const olcer = (ctx: Ctx, font: string) => (m: string): number => {
  ctx.font = font;
  return ctx.measureText(m).width;
};

/** Resmi kutuya "cover" olarak çizer (taşan kısım kırpılır). */
function kapla(ctx: Ctx, img: HTMLImageElement | null, k: Kutu, bos = '#1c1d21'): void {
  if (!img) {
    ctx.fillStyle = bos;
    ctx.fillRect(k.x, k.y, k.w, k.h);
    return;
  }
  const oran = Math.max(k.w / img.naturalWidth, k.h / img.naturalHeight);
  const w = img.naturalWidth * oran;
  const h = img.naturalHeight * oran;
  ctx.save();
  ctx.beginPath();
  ctx.rect(k.x, k.y, k.w, k.h);
  ctx.clip();
  ctx.drawImage(img, k.x + (k.w - w) / 2, k.y + (k.h - h) / 2, w, h);
  ctx.restore();
}

function zemin(ctx: Ctx, st: Stats): void {
  ctx.fillStyle = ARKA;
  ctx.fillRect(0, 0, KART_W, KART_H);
  const renk = st.yilin_paleti?.colors[0]?.hex;
  if (renk) {
    const g = ctx.createLinearGradient(0, 0, 0, KART_H * 0.55);
    g.addColorStop(0, `${renk}59`);
    g.addColorStop(1, `${renk}00`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, KART_W, KART_H * 0.55);
  }
}

async function cerceve(ctx: Ctx, st: Stats, marka: { x: number; y: number }, alanAdi: { x: number; y: number }, atif: Kutu): Promise<void> {
  yaz(ctx, t('marka'), marka.x, marka.y, `500 84px ${BAS}`, METIN);
  yaz(ctx, t('kart_alan'), alanAdi.x, alanAdi.y, `600 34px ${MET}`, SOLUK);
  // TMDB atfı: küçük logo + resmî cümle (ürün adından belirgin biçimde daha küçük).
  const logo = await resimYukle(`${import.meta.env.BASE_URL}tmdb-logo.svg`);
  if (logo) ctx.drawImage(logo, atif.x, atif.y, 137, 18);
  const font = `400 21px ${MET}`;
  const { satirlar } = metniSar(olcer(ctx, font), t('tmdb_atif_resmi'), atif.w, 2);
  satirlar.forEach((s, i) => yaz(ctx, s, atif.x, atif.y + 52 + i * 28, font, SOLUK));
  void st;
}

function tuval(): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = KART_W;
  c.height = KART_H;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas');
  return [c, ctx];
}

// ---------- (a) Özet ----------
async function ozetKarti(st: Stats): Promise<HTMLCanvasElement> {
  const satirlar = odulSatirlari(st);
  const yildiz = satirlar[0] ?? null;
  const sayilar = ozetSayilari(st);
  const d = ozetDuzeni(sayilar.length, yildiz !== null && !!yildiz.odul.film.poster_id);
  const afis = yildiz ? await afisYukle(yildiz.odul.film.poster_id, 'w185') : null;
  const [c, ctx] = tuval();
  zemin(ctx, st);
  yaz(ctx, buyuk(t('kapak_ust', { year: st.year })), d.kicker.x, d.kicker.y, `600 40px ${MET}`, TURKUAZ);
  const ad = st.username || t('kapak_zip_adi');
  const boyut = sigan((m, b) => olcer(ctx, `500 ${b}px ${BAS}`)(m), ad, d.ad.enFazla, 170, 70);
  yaz(ctx, ad, d.ad.x, d.ad.y, `500 ${boyut}px ${BAS}`, METIN);
  sayilar.forEach(([deger, etiket], i) => {
    const k = d.hucreler[i];
    yaz(ctx, deger, k.x, k.y + 96, `500 124px ${BAS}`, TURKUAZ);
    yaz(ctx, etiket, k.x, k.y + 176, `600 36px ${MET}`, SOLUK);
  });
  if (d.afis && d.afisMetin && yildiz) {
    kapla(ctx, afis, d.afis);
    const m = d.afisMetin;
    yaz(ctx, yildiz.etiket, m.x, m.y + 44, `600 36px ${MET}`, TURUNCU);
    const font = `500 76px ${BAS}`;
    const baslik = metniSar(olcer(ctx, font), filmAdi(yildiz.odul.film), m.w, 5);
    baslik.satirlar.forEach((s, i) => yaz(ctx, s, m.x, m.y + 130 + i * 80, font, METIN));
    const gf = `400 36px ${MET}`;
    const g = metniSar(olcer(ctx, gf), yildiz.gerekce, m.w, 3);
    const gy = m.y + 130 + baslik.satirlar.length * 80 + 24;
    g.satirlar.forEach((s, i) => yaz(ctx, s, m.x, gy + i * 46, gf, SOLUK));
  }
  await cerceve(ctx, st, d.marka, d.alanAdi, d.atif);
  return c;
}

// ---------- (b) Mozaik + yılın renkleri ----------
async function mozaikKarti(st: Stats): Promise<HTMLCanvasElement> {
  const filmler = (st.poster_mozaik?.films ?? []).filter((f) => f.poster_id);
  const d = mozaikDuzeni(filmler.length);
  const boyut = d.hucre > 70 ? 'w185' : 'w92';
  const resimler = await Promise.all(filmler.map((f) => afisYukle(f.poster_id, boyut)));
  const [c, ctx] = tuval();
  zemin(ctx, st);
  yaz(ctx, buyuk(t('mozaik_baslik')), d.baslik.x, d.baslik.y, `600 40px ${MET}`, TURKUAZ);
  // Yüklenemeyen poster atlanır (boş hücre kalmasın diye koyu zemin değil, hiç çizilmez).
  resimler.forEach((img, i) => {
    if (img) kapla(ctx, img, d.hucreler[i]);
  });
  const p = st.yilin_paleti;
  if (p && p.colors.length > 0) {
    yaz(ctx, t('palet_baslik'), d.paletBaslik.x, d.paletBaslik.y, `500 64px ${BAS}`, METIN);
    const w = d.palet.w / p.colors.length;
    p.colors.forEach((col, i) => {
      ctx.fillStyle = col.hex;
      ctx.fillRect(d.palet.x + i * w, d.palet.y, w, d.palet.h);
      const cx = d.palet.x + i * w + w / 2;
      yaz(ctx, col.hex, cx, d.palet.y + d.palet.h + 38, `600 26px ${MET}`, METIN, 'center');
      yaz(ctx, tn('palet_oy', col.films), cx, d.palet.y + d.palet.h + 72, `400 26px ${MET}`, SOLUK, 'center');
    });
  }
  await cerceve(ctx, st, { x: KENAR, y: 150 }, d.alanAdi, d.atif);
  return c;
}

// ---------- (c) Ödüller ----------
async function odulKarti(st: Stats): Promise<HTMLCanvasElement> {
  const satirlar = odulSatirlari(st).slice(0, 5);
  const d = odulDuzeni(satirlar.length);
  const resimler = await Promise.all(satirlar.map((s) => afisYukle(s.odul.film.poster_id, 'w185')));
  const [c, ctx] = tuval();
  zemin(ctx, st);
  yaz(ctx, t('odul_baslik'), d.baslik.x, d.baslik.y + 40, `500 112px ${BAS}`, METIN);
  satirlar.forEach((s, i) => {
    const sd = d.satirlar[i];
    kapla(ctx, resimler[i], sd.afis);
    const m = sd.metin;
    yaz(ctx, s.etiket, m.x, m.y + 36, `600 32px ${MET}`, TURUNCU);
    const bf = `500 62px ${BAS}`;
    const b = metniSar(olcer(ctx, bf), filmAdi(s.odul.film), m.w, 2);
    b.satirlar.forEach((satir, j) => yaz(ctx, satir, m.x, m.y + 100 + j * 64, bf, METIN));
    const gf = `400 32px ${MET}`;
    const gy = m.y + 100 + b.satirlar.length * 64 + 14;
    metniSar(olcer(ctx, gf), s.gerekce, m.w, 2).satirlar.forEach((satir, j) => yaz(ctx, satir, m.x, gy + j * 40, gf, SOLUK));
  });
  await cerceve(ctx, st, { x: KENAR, y: 150 }, d.alanAdi, d.atif);
  return c;
}

/** Kartın var olabilmesi için gereken veri (yoksa seçenek gösterilmez). */
export function kartMumkun(tur: KartTuru, st: Stats): boolean {
  if (tur === 'ozet') return true;
  if (tur === 'mozaik') return (st.poster_mozaik?.films.filter((f) => f.poster_id).length ?? 0) >= 6;
  return odulSatirlari(st).length > 0;
}

export async function kartCiz(tur: KartTuru, st: Stats): Promise<HTMLCanvasElement> {
  await yazilariYukle();
  if (tur === 'ozet') return ozetKarti(st);
  if (tur === 'mozaik') return mozaikKarti(st);
  return odulKarti(st);
}

export function kartBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((coz, red) => c.toBlob((b) => (b ? coz(b) : red(new Error('toBlob'))), 'image/png'));
}
