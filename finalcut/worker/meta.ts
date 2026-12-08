// Link önizlemesi (Open Graph) meta'ları: yalnızca URL'den kurulabilen bilgi (ağdan veri çekilmez).
// Snapshot (/z/) bağlantıları herkese açıktır; yalnızca o bağlantının zaten gösterdiği bilgi (yıl) yazılır.
import { SERVIS } from './basliklar.ts';
import { digerDilYolu, type Dil, type Rota } from './rota.ts';

export const URUN = 'Final Cut';

const METIN = {
  en: {
    ana_baslik: 'Final Cut: your Letterboxd year, cut to a story',
    ana_aciklama: 'Posters, colours, streaks, hot takes and a world map: your Letterboxd year as a short story. Free, no sign-up.',
    kisi_baslik: (u: string, y: number) => `${u}'s ${y} in film · Final Cut`,
    kisi_aciklama: (u: string, y: number) => `${u}'s Letterboxd ${y}, cut to a story: films, hours, streaks and hot takes.`,
    zip_baslik: (y: number) => `A ${y} in film · Final Cut`,
    zip_aciklama: (y: number) => `A Letterboxd ${y}, cut to a story: films, hours, streaks and hot takes.`,
    locale: 'en_US',
    alt: 'Final Cut link preview',
  },
  tr: {
    ana_baslik: 'Final Cut: Letterboxd yılın bir hikâye olarak',
    ana_aciklama: 'Posterler, renkler, seriler, aykırı fikirler ve bir dünya haritası: Letterboxd yılın kısa bir hikâye olarak. Ücretsiz, üyelik yok.',
    kisi_baslik: (u: string, y: number) => `${u} · ${y} sinema yılı · Final Cut`,
    kisi_aciklama: (u: string, y: number) => `${u} kullanıcısının Letterboxd ${y} yılı, bir hikâye olarak: filmler, saatler, seriler ve aykırı fikirler.`,
    zip_baslik: (y: number) => `${y} sinema yılı · Final Cut`,
    zip_aciklama: (y: number) => `Bir Letterboxd ${y} yılı, bir hikâye olarak: filmler, saatler, seriler ve aykırı fikirler.`,
    locale: 'tr_TR',
    alt: 'Final Cut bağlantı önizlemesi',
  },
} as const;

export interface Meta {
  baslik: string;
  aciklama: string;
  /** <head>'e eklenecek HTML (canonical, hreflang, og:*, twitter:*, robots). */
  ek: string;
}

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Servis OG ucu; Türkçe sayfalar `?dil=tr` ile Türkçe etiketli görsel ister. */
export function ogGorseli(rota: Rota): string {
  const dil = rota.dil === 'tr' ? '?dil=tr' : '';
  if (rota.tur === 'story') {
    return rota.kaynak === 'u'
      ? `${SERVIS}/og/profiles/${rota.anahtar}/${rota.yil}.png${dil}`
      : `${SERVIS}/og/snapshots/${rota.anahtar}/${rota.yil}.png${dil}`;
  }
  return `${SERVIS}/og/default.png${dil}`;
}

export function metaKur(rota: Rota, kok: string): Meta {
  const m = METIN[rota.dil];
  let baslik: string = m.ana_baslik;
  let aciklama: string = m.ana_aciklama;
  if (rota.tur === 'story') {
    baslik = rota.kaynak === 'u' ? m.kisi_baslik(rota.anahtar, rota.yil) : m.zip_baslik(rota.yil);
    aciklama = rota.kaynak === 'u' ? m.kisi_aciklama(rota.anahtar, rota.yil) : m.zip_aciklama(rota.yil);
  }
  const kanonik = kok + rota.kanonik;
  const diger: Dil = rota.dil === 'tr' ? 'en' : 'tr';
  const etiketler = [
    // Ham veri ve içe aktarma ilerlemesi arama sonuçlarında istenmez.
    rota.tur === 'ham' || rota.tur === 'import' ? '<meta name="robots" content="noindex" />' : '',
    `<link rel="canonical" href="${esc(kanonik)}" />`,
    `<link rel="alternate" hreflang="${rota.dil}" href="${esc(kanonik)}" />`,
    `<link rel="alternate" hreflang="${diger}" href="${esc(kok + digerDilYolu(rota.kanonik, rota.dil))}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${URUN}" />`,
    `<meta property="og:locale" content="${m.locale}" />`,
    `<meta property="og:url" content="${esc(kanonik)}" />`,
    `<meta property="og:title" content="${esc(baslik)}" />`,
    `<meta property="og:description" content="${esc(aciklama)}" />`,
    `<meta property="og:image" content="${esc(ogGorseli(rota))}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(m.alt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(baslik)}" />`,
    `<meta name="twitter:description" content="${esc(aciklama)}" />`,
    `<meta name="twitter:image" content="${esc(ogGorseli(rota))}" />`,
  ].filter(Boolean);
  return { baslik, aciklama, ek: etiketler.join('\n    ') };
}
