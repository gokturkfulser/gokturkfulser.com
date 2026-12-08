// Paylaşım kartları: 1080x1920 PNG, Canvas 2D ile DOĞRUDAN çizilir (ekran görüntüsü / html-to-image yok; CSP uyumlu).
// Dil story ile aynı: tam ekran kullanıcı paleti zemini (tema.ts'teki aynı fonksiyonlar), Bricolage Grotesque, dev
// rakamlar, kart/kenarlık yok. Yazı tipi FontFace ile yüklenir ve document.fonts.ready beklenir; posterler kendi
// servisimizden crossorigin="anonymous" (servis CORS'u finalcut origin'ine izin verir) -> tuval kirlenmez, toBlob çalışır.
import bricolageLatin from '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2?url';
import bricolageExt from '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-ext-wght-normal.woff2?url';
import { posterUrl, type Stats } from './api.ts';
import { puan } from './bicim.ts';
import { KART_H, KART_W, metniSar, ozetDuzeni, renklerDuzeni, sigan, top5Duzeni, type Kutu } from './kart-duzen.ts';
import { buyuk, t, tn } from './metinler.ts';
import { filmAdi, ozetSayilari } from './ozet-veri.ts';
import { paletAdlari, posterliFilmler } from './sahne-kapak.ts';
import { seritSec, spektrumSirala } from './spektrum.ts';
import { BUYUK_ESIK, KREM, MUREKKEP, ORNEK_PALET, buyukMetinRengi, kontrast, temaKur, temalariDagit, zeminHavuzu, type Tema } from './tema.ts';

export type KartTuru = 'ozet' | 'renkler' | 'top5';
export const KART_TURLERI: KartTuru[] = ['ozet', 'renkler', 'top5'];

const FONT = '"FC Bricolage", system-ui, sans-serif';

const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';

let yazilar: Promise<void> | null = null;

/** Yazı tipini FontFace ile yükler (tek sefer; değişken ağırlık 200–800) ve document.fonts.ready'yi bekler. */
export function yazilariYukle(): Promise<void> {
  yazilar ??= (async () => {
    const tanim: [string, string][] = [
      [bricolageLatin, LATIN],
      [bricolageExt, LATIN_EXT],
    ];
    const yuzler = tanim.map(([url, aralik]) => new FontFace('FC Bricolage', `url(${url}) format('woff2')`, { weight: '200 800', unicodeRange: aralik }));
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

function yaz(ctx: Ctx, metin: string, x: number, y: number, agirlik: number, boyut: number, renk: string, hiza: CanvasTextAlign = 'left'): void {
  ctx.font = `${agirlik} ${boyut}px ${FONT}`;
  ctx.fillStyle = renk;
  ctx.textAlign = hiza;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(metin, x, y);
}

const olcer = (ctx: Ctx, agirlik: number, boyut: number) => (m: string): number => {
  ctx.font = `${agirlik} ${boyut}px ${FONT}`;
  return ctx.measureText(m).width;
};

/** Metin enFazla piksele sığana dek küçülen boyutta yazılır. */
function sigdirYaz(ctx: Ctx, metin: string, x: number, y: number, agirlik: number, enFazla: number, baslangic: number, alt: number, renk: string, hiza: CanvasTextAlign = 'left'): number {
  const b = sigan((m, bo) => olcer(ctx, agirlik, bo)(m), metin, enFazla, baslangic, alt);
  yaz(ctx, metin, x, y, agirlik, b, renk, hiza);
  return b;
}

/** Resmi kutuya "cover" olarak çizer (taşan kısım kırpılır). */
function kapla(ctx: Ctx, img: HTMLImageElement | null, k: Kutu, bos: string): void {
  if (!img) {
    ctx.fillStyle = bos;
    ctx.fillRect(k.x, k.y, k.w, k.h);
    return;
  }
  const oran = Math.max(k.w / img.naturalWidth, k.h / img.naturalHeight);
  const w = img.naturalWidth * oran;
  const h = img.naturalHeight * oran;
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.beginPath();
  ctx.rect(k.x, k.y, k.w, k.h);
  ctx.clip();
  ctx.drawImage(img, k.x + (k.w - w) / 2, k.y + (k.h - h) / 2, w, h);
  ctx.restore();
}

/**
 * Renkler kartının zemini: gösterilen 5 renk karesinden biri olamaz (kare zeminde kaybolur) ve baskın renk
 * (kelime) zeminle >= 3:1 olmalı. Zemin havuzundan (palet + açık/koyu türevler) ilk uygun renk; yoksa krem/mürekkep.
 */
export function renklerTemasi(palet: string[], gosterilen: string[]): Tema {
  const yasak = new Set(gosterilen.map((c) => c.toLowerCase()));
  const baskin = palet[0];
  const uygun = zeminHavuzu(palet).find((c) => !yasak.has(c.toLowerCase()) && (!baskin || kontrast(c, baskin) >= BUYUK_ESIK));
  if (uygun) return temaKur(uygun, palet);
  const yedek = baskin && kontrast(KREM, baskin) >= kontrast(MUREKKEP, baskin) ? KREM : MUREKKEP;
  return temaKur(yedek, palet);
}

/** Üç kartın teması: story ile aynı fonksiyonlar (zemin = yılın paletinden, ön plan = en yüksek kontrast). */
export function kartTemalari(st: Stats): { palet: string[]; temalar: [Tema, Tema, Tema] } {
  const palet = st.yilin_paleti?.colors.map((c) => c.hex) ?? [];
  const p = palet.length > 0 ? palet : ORNEK_PALET;
  const temalar = temalariDagit(p, [
    { tur: 'kullanici', zemin: 0 },
    { tur: 'kullanici', zemin: 1 },
    { tur: 'kullanici', zemin: 2 },
  ]);
  return { palet: p, temalar: temalar as [Tema, Tema, Tema] };
}

function tuval(tema: Tema): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = KART_W;
  c.height = KART_H;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.fillStyle = tema.zemin;
  ctx.fillRect(0, 0, KART_W, KART_H);
  return [c, ctx];
}

/** Köşede marka + adres, altta TMDB atfı (logo + resmî cümle). */
async function cerceve(ctx: Ctx, tema: Tema, d: { marka: { x: number; y: number }; adres: { x: number; y: number }; atif: Kutu }): Promise<void> {
  yaz(ctx, t('marka'), d.marka.x, d.marka.y, 800, 54, tema.on);
  yaz(ctx, t('kart_alan'), d.adres.x, d.adres.y, 600, 30, tema.ikincil, 'right');
  const logo = await resimYukle(`${import.meta.env.BASE_URL}tmdb-logo.svg`);
  if (logo) ctx.drawImage(logo, d.atif.x, d.atif.y, 137, 18);
  const { satirlar } = metniSar(olcer(ctx, 400, 21), t('tmdb_atif_resmi'), d.atif.w, 2);
  satirlar.forEach((s, i) => yaz(ctx, s, d.atif.x, d.atif.y + 52 + i * 28, 400, 21, tema.ikincil));
}

/** Posterlerin baskın renkleri tonda sıralı dikey şeritler (story spektrumuyla aynı sıra); renk yoksa palet. */
function spektrumCiz(ctx: Ctx, st: Stats, palet: string[], k: Kutu): void {
  const renkli = spektrumSirala(posterliFilmler(st));
  const renkler = renkli.length >= 6 ? seritSec(renkli, 48).map((f) => f.color) : palet;
  const w = k.w / renkler.length;
  renkler.forEach((hex, i) => {
    ctx.fillStyle = hex;
    ctx.fillRect(Math.floor(k.x + i * w), k.y, Math.ceil(w) + 1, k.h);
  });
}

/** Özet kartındaki 4 sayı: film, saat, ülke, hot take (yoksa özetteki diğerlerinden tamamlanır). */
export function dortSayi(st: Stats): [string, string][] {
  const tum = ozetSayilari(st);
  const oncelik = [t('kapanis_film'), t('kapanis_saat'), t('kapanis_ulke'), t('kapanis_hot')];
  const secilen = oncelik.map((e) => tum.find(([, etiket]) => etiket === e)).filter((x): x is [string, string] => !!x);
  for (const x of tum) if (secilen.length < 4 && !secilen.includes(x)) secilen.push(x);
  return secilen.slice(0, 4);
}

// ---------- (a) Özet ----------
async function ozetKarti(st: Stats): Promise<HTMLCanvasElement> {
  const { palet, temalar } = kartTemalari(st);
  const tema = temalar[0];
  const sayilar = dortSayi(st);
  const d = ozetDuzeni(sayilar.length);
  const [c, ctx] = tuval(tema);
  const ad = st.username || t('kapak_zip_adi');
  sigdirYaz(ctx, ad, d.ad.x, d.ad.y, 800, d.ad.enFazla, 170, 60, tema.on);
  yaz(ctx, String(st.year), d.yil.x, d.yil.y, 600, 72, tema.ikincil);
  sayilar.forEach(([deger, etiket], i) => {
    const k = d.hucreler[i];
    sigdirYaz(ctx, deger, k.x, k.y + 230, 800, k.w - 30, 230, 110, tema.vurgu);
    sigdirYaz(ctx, etiket, k.x, k.y + 230 + 62, 600, k.w - 30, 46, 30, tema.on);
  });
  await cerceve(ctx, tema, d);
  spektrumCiz(ctx, st, palet, d.bant);
  return c;
}

// ---------- (b) Renkler ----------
async function renklerKarti(st: Stats): Promise<HTMLCanvasElement> {
  const { palet } = kartTemalari(st);
  const renkler = st.yilin_paleti?.colors.slice(0, 5) ?? [];
  const tema = renklerTemasi(palet, renkler.map((c) => c.hex));
  const adlar = paletAdlari(renkler);
  const d = renklerDuzeni(renkler.length);
  const [c, ctx] = tuval(tema);
  yaz(ctx, t('kart_renk_ust'), d.ust.x, d.ust.y, 600, 58, tema.ikincil);
  const kelimeRengi = renkler[0] ? buyukMetinRengi(tema.zemin, renkler[0].hex, palet) : tema.vurgu;
  sigdirYaz(ctx, buyuk(adlar[0] ?? ''), d.kelime.x, d.kelime.y, 800, d.kelime.enFazla, 250, 90, kelimeRengi);
  spektrumCiz(ctx, st, palet, d.bant);
  renkler.forEach((col, i) => {
    const k = d.ornekler[i];
    ctx.fillStyle = col.hex;
    ctx.fillRect(k.x, k.y, k.w, k.h);
    const adSatir = metniSar(olcer(ctx, 700, 30), adlar[i], d.adGenislik, 2).satirlar;
    adSatir.forEach((s, j) => yaz(ctx, s, k.x, d.adY + j * 36, 700, 30, tema.on));
    yaz(ctx, tn('palet_oy', col.films), k.x, d.adY + adSatir.length * 36 + 6, 400, 26, tema.ikincil);
  });
  await cerceve(ctx, tema, d);
  return c;
}

// ---------- (c) İlk 5 ----------
async function top5Karti(st: Stats): Promise<HTMLCanvasElement> {
  const { temalar } = kartTemalari(st);
  const tema = temalar[2];
  const favs = (st.favoriler?.films ?? []).slice(0, 5);
  const d = top5Duzeni(favs.length);
  const resim = await Promise.all(favs.map((f) => afisYukle(f.poster_id, 'w185')));
  const [c, ctx] = tuval(tema);
  const bos = `${tema.on}22`;
  yaz(ctx, t('kart_top5_baslik'), d.baslik.x, d.baslik.y, 800, 84, tema.on);
  kapla(ctx, resim[0] ?? null, d.bir, bos);
  d.kucukler.forEach((k, i) => kapla(ctx, resim[i + 1] ?? null, k, bos));
  favs.forEach((f, i) => {
    const sd = d.satirlar[i];
    yaz(ctx, String(i + 1), sd.no.x, sd.no.y, 800, 64, tema.vurgu);
    sigdirYaz(ctx, filmAdi(f), sd.ad.x, sd.ad.y, 700, sd.ad.enFazla, 46, 28, tema.on);
    yaz(ctx, t('s_fav_puan', { rating: puan(f.rating) }), sd.puan.x, sd.puan.y, 600, 42, tema.ikincil, 'right');
  });
  await cerceve(ctx, tema, d);
  return c;
}

/** Kartın var olabilmesi için gereken veri (yoksa seçenek gösterilmez). */
export function kartMumkun(tur: KartTuru, st: Stats): boolean {
  if (tur === 'ozet') return true;
  if (tur === 'renkler') return (st.yilin_paleti?.colors.length ?? 0) >= 3;
  return (st.favoriler?.films.length ?? 0) >= 3;
}

export async function kartCiz(tur: KartTuru, st: Stats): Promise<HTMLCanvasElement> {
  await yazilariYukle();
  if (tur === 'ozet') return ozetKarti(st);
  if (tur === 'renkler') return renklerKarti(st);
  return top5Karti(st);
}

export function kartBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((coz, red) => c.toBlob((b) => (b ? coz(b) : red(new Error('toBlob'))), 'image/png'));
}
