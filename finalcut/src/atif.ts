// TMDB atfı (TMDB API kullanım şartları, bölüm 3): TMDB logosu + zorunlu bildirim metni. Logo, bizim
// kendi işaretimizden daha az belirgin tutulur (küçük, soluk zemin). Hem kapanış slaytında hem
// form sayfasında kullanılır.
import { h } from './dom.ts';
import { DIL, t } from './metinler.ts';

export function atifBlogu(): HTMLElement {
  const resmi = t('tmdb_atif_resmi');
  return h(
    'div',
    { class: 'atif' },
    h('img', { class: 'atif-logo', src: `${import.meta.env.BASE_URL}tmdb-logo.svg`, alt: t('tmdb_logo_alt'), width: 91, height: 12 }),
    h('p', null, t('tmdb_atif')),
    DIL !== 'en' && resmi !== t('tmdb_atif') ? h('p', { lang: 'en' }, resmi) : null,
  );
}

/** Ürün adı "Final Cut" (site/DESIGN.md: Cormorant yalnızca koyu bantta ve ≥ 24 px; story koyu bantta, 2 rem).
 *  TMDB logosundan belirgin biçimde daha büyüktür. `by` kapanış ve form sayfasında "by gokturkfulser.com" bağlantısını ekler. */
export function markaYazisi(by = false): HTMLElement {
  return h(
    'div',
    { class: 'marka' },
    h('p', { class: 'marka-yazisi' }, t('marka')),
    by ? h('p', { class: 'marka-by' }, h('a', { href: 'https://gokturkfulser.com', target: '_blank', rel: 'noopener' }, t('marka_by'))) : null,
  );
}
