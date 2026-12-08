// Kapanış özeti ve ödül satırlarının tek kaynağı: hem slaytlar hem paylaşım kartları kullanır (DOM yok).
import type { FilmOdulu, FilmRef, Stats } from './api.ts';
import { gunAyYil, ondalik, puan, sureHm } from './bicim.ts';
import { sayi, t } from './metinler.ts';

export const filmAdi = (f: FilmRef): string => (f.year ? `${f.title} (${f.year})` : f.title);
export const yuzde = (oran: number): string => sayi(oran, { style: 'percent', maximumFractionDigits: 0 });

/** [değer, etiket]: kapanış özetindeki sayılar (veri yoksa o sayı yok). */
export function ozetSayilari(st: Stats): [string, string][] {
  const s: [string, string][] = [[sayi(st.unique_films), t('kapanis_film')]];
  if (st.toplam_sure) s.push([sayi(st.toplam_sure.hours), t('kapanis_saat')]);
  if (st.en_uzun_seri) s.push([sayi(st.en_uzun_seri.days), t('kapanis_seri')]);
  if (st.ulkeler) s.push([sayi(st.ulkeler.country_count), t('kapanis_ulke')]);
  if (st.hot_take) s.push([sayi(Math.round(st.hot_take.index)), t('kapanis_hot')]);
  const y = st.sinema_yasi;
  if (y) s.push(y.cerceve === 'guncel' ? [yuzde(y.recent_share), t('kapanis_guncel')] : [sayi(Math.round(y.median_age)), t('kapanis_yas')]);
  return s;
}

export interface OdulSatiri {
  etiket: string;
  odul: FilmOdulu;
  gerekce: string;
}

/** Ödüller (en çok 5), slayttaki sırayla; ikinci satır kısa gerekçedir. */
export function odulSatirlari(st: Stats): OdulSatiri[] {
  const o = st.oduller;
  if (!o) return [];
  const s: OdulSatiri[] = [];
  if (o.yilin_filmi) {
    const f = o.yilin_filmi;
    const r = puan(f.rating ?? 0);
    s.push({ etiket: t('odul_yilin_filmi'), odul: f, gerekce: f.liked ? t('odul_gerekce_film_begeni', { rating: r }) : t('odul_gerekce_film', { rating: r }) });
  }
  if (o.hayal_kirikligi) {
    const f = o.hayal_kirikligi;
    s.push({
      etiket: t('odul_hayal_kirikligi'),
      odul: f,
      gerekce: t('odul_gerekce_hayal', { rating: puan(f.rating ?? 0), avg: ondalik(f.vote_average ?? 0, 1), diff: ondalik(Math.abs(f.diff ?? 0), 1) }),
    });
  }
  if (o.en_uzun_yolculuk) s.push({ etiket: t('odul_en_uzun_yolculuk'), odul: o.en_uzun_yolculuk, gerekce: t('odul_gerekce_sure', { sure: sureHm(o.en_uzun_yolculuk.runtime ?? 0) }) });
  if (o.en_eski) s.push({ etiket: t('odul_en_eski'), odul: o.en_eski, gerekce: t('odul_gerekce_eski', { date: o.en_eski.release_date ? gunAyYil(o.en_eski.release_date) : '?' }) });
  if (o.en_kisa) s.push({ etiket: t('odul_en_kisa'), odul: o.en_kisa, gerekce: t('odul_gerekce_sure', { sure: sureHm(o.en_kisa.runtime ?? 0) }) });
  return s;
}
