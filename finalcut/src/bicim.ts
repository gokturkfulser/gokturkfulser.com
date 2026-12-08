// Intl biçimleme: tarih, liste, bölge/dil adı, süre. Dil: sayfanın <html lang>'ı (metinler.ts).
import { DIL, LOCALE, sayi, t, tn } from './metinler.ts';

const tarihBicimi = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', timeZone: 'UTC' });
const tarihYilBicimi = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const ayBicimi = new Intl.DateTimeFormat(LOCALE, { month: 'long', timeZone: 'UTC' });
const ayKisaBicimi = new Intl.DateTimeFormat(LOCALE, { month: 'short', timeZone: 'UTC' });
const gunKisaBicimi = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', timeZone: 'UTC' });
const gunUzunBicimi = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', timeZone: 'UTC' });

/** 'YYYY-MM-DD' -> UTC gece yarısı (saat dilimi kaymasın). */
export const utc = (iso: string): Date => new Date(`${iso.slice(0, 10)}T00:00:00Z`);

export const gunAy = (iso: string): string => tarihBicimi.format(utc(iso));
export const gunAyYil = (iso: string): string => tarihYilBicimi.format(utc(iso));
export const ayAdi = (ay1: number): string => ayBicimi.format(new Date(Date.UTC(2001, ay1 - 1, 1)));
export const ayKisa = (ay1: number): string => ayKisaBicimi.format(new Date(Date.UTC(2001, ay1 - 1, 1)));
export const gunKisa = (iso: string): string => gunKisaBicimi.format(utc(iso));
export const gunUzun = (iso: string): string => gunUzunBicimi.format(utc(iso));

/** "5 – 11 Mart" gibi aralık yerine iki uç; metinlerde {start} – {end} olarak kullanılır. */
export const ondalik = (n: number, basamak = 1): string =>
  sayi(n, { minimumFractionDigits: 0, maximumFractionDigits: basamak });

/** Yıldız puanı: 3,5 / 3.5; tam sayıda ondalıksız. */
export const puan = (n: number): string => ondalik(n, 1);

const bolgeAdlari = (() => {
  try {
    return new Intl.DisplayNames([LOCALE], { type: 'region' });
  } catch {
    return null;
  }
})();
const dilAdlari = (() => {
  try {
    return new Intl.DisplayNames([LOCALE], { type: 'language' });
  } catch {
    return null;
  }
})();

/** ISO 3166-1 alpha-2 -> ülke adı (desteklenmezse kodun kendisi). */
export function ulkeAdi(kod: string): string {
  try {
    return bolgeAdlari?.of(kod) ?? kod;
  } catch {
    return kod;
  }
}

/** ISO 639-1 -> dil adı (TMDB 'xx' = dil yok, 'cn' = Kantonca; Intl bilmeyebilir). */
export function dilAdi(kod: string): string {
  const takma: Record<string, string> = { cn: 'yue', xx: 'und' };
  try {
    const ad = dilAdlari?.of(takma[kod] ?? kod);
    return ad && ad !== 'und' ? ad : kod;
  } catch {
    return kod;
  }
}

/** Dakika -> "5 sa 30 dk" / "5 h 30 min". */
export function sureHm(dk: number): string {
  const sa = Math.floor(dk / 60);
  const m = dk % 60;
  if (sa === 0) return t('sure_m', { m: sayi(m) });
  if (m === 0) return t('sure_h', { h: sayi(sa) });
  return t('sure_hm', { h: sayi(sa), m: sayi(m) });
}

/** Haftanın günü kısa adı (tek harf) — Pzt..Paz sırası için. */
export function gunHarfi(pazartesiIndeksi: number): string {
  return new Intl.DateTimeFormat(LOCALE, { weekday: 'narrow', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2024, 0, 1 + pazartesiIndeksi)), // 2024-01-01 Pazartesi
  );
}

export const ayGun = (yil: number, ay0: number): number => new Date(Date.UTC(yil, ay0 + 1, 0)).getUTCDate();

export function sureTahmini(sn: number): string {
  return sn < 90 ? t('sure_sn', { n: Math.max(1, Math.round(sn)) }) : t('sure_dk', { n: Math.ceil(sn / 60) });
}

export function yasMetni(n: number): string {
  return tn('yas_yil', Math.round(n));
}

export const dilKodu = DIL;
