// "2026 filmlerinden ilk 10": o yıl ÇIKAN filmler (favoriler slaytı ise çıkış yılına bakmaz). 1. büyük, 2–4 orta posterli,
// 5–10 iki sütun küçük posterli. Giriş: ondan bire geri sayım (toplam ~3 sn); poster avı yalnızca favorilerdedir.
import type { Favori } from './api.ts';
import { puan } from './bicim.ts';
import { h } from './dom.ts';
import { EASE_CIKIS, EASE_YAY } from './hareket.ts';
import { filmAdi } from './ozet-veri.ts';
import { posterKutu } from './poster.ts';
import { srTablo } from './grafik.ts';
import { t } from './metinler.ts';
import { ara, baslik, dipnot, ic, slaytKok, type Baglam, type Slayt } from './slayt.ts';

const sira = (i: number): string => (i === 0 ? 'cik-bir' : i < 4 ? 'cik-orta' : 'cik-kucuk');

function oge(f: Favori, i: number): HTMLElement {
  return h(
    'div',
    { class: `cik ${sira(i)}` },
    posterKutu(f, i < 4 ? 'w185' : 'w92', 'cik-p', false, { eager: true }),
    h('div', { class: 'cik-yazi' }, h('span', { class: 'cik-no' }, String(i + 1)), h('p', { class: 'cik-ad' }, f.title), h('p', { class: 'cik-puan' }, t('s_fav_puan', { rating: puan(f.rating) }))),
  );
}

export function cikanlarSlayt(b: Baglam): Slayt | null {
  const { st } = b;
  const films = st.yil_cikanlar?.films ?? [];
  if (films.length < 5) return null;
  const ogeler = films.map(oge);
  const bas = [ara(t('s_cik_ara', { year: st.year })), baslik(t('s_cik_baslik', { n: films.length }))];
  const gorsel = h(
    'div',
    { class: 'cik-liste', 'aria-hidden': 'true' },
    ogeler[0],
    h('div', { class: 'cik-ortalar' }, ...ogeler.slice(1, 4)),
    h('div', { class: 'cik-kucukler' }, ...ogeler.slice(4)),
  );
  const el = slaytKok(
    'cikanlar',
    ic(...bas, gorsel, srTablo(t('s_cik_etiket', { year: st.year }), ['#', t('hafta_tablo_film'), '★'], films.map((f, i) => [i + 1, filmAdi(f), puan(f.rating)]))),
    dipnot(t('s_cik_dipnot', { year: st.year, n: st.yil_cikanlar!.rated })),
  );
  return {
    anahtar: 'cikanlar',
    el,
    tema: b.tema,
    oynat: (o) => {
      o.girisSirali(bas);
      let gecikme = 450;
      for (let i = ogeler.length - 1; i > 0; i--) {
        const orta = i < 4;
        void o.oyna(ogeler[i], [{ opacity: 0, transform: `translateY(${orta ? 24 : 14}px)` }, { opacity: 1, transform: 'translateY(0)' }], { duration: orta ? 520 : 380, delay: gecikme, easing: EASE_CIKIS });
        gecikme += orta ? 260 : 130;
      }
      // birinci: kısa bir nefesten sonra büyüyerek gelir
      void o.oyna(ogeler[0], [{ opacity: 0, transform: 'scale(0.82)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 750, delay: gecikme + 280, easing: EASE_YAY });
    },
  };
}
