// Kapak ("projektör") ve Renkler ("erime") slaytları + ortak spektrum bandı.
// DOM her zaman SON hâldedir; animasyonlar o hâle doğru oynar (hareket.ts).
import { posterUrl, type Stats } from './api.ts';
import { h } from './dom.ts';
import { EASE_CIKIS, EASE_YAY, EASE_YUMUSAK, tohumluKaristir, tohumluRastgele, type Oynatici } from './hareket.ts';
import { renkAdi, sayi, t, tn } from './metinler.ts';
import { ara, baslik, dev, degisken, dipnot, ic, kelime, metin, renkKutusu, slaytKok, srMetin, varsayilanGiris, type Baglam, type Slayt } from './slayt.ts';
import { seritSec, spektrumSirala } from './spektrum.ts';
import { buyukMetinRengi, hexHsl } from './tema.ts';

type MozaikFilm = NonNullable<Stats['poster_mozaik']>['films'][number];
type Renkli = MozaikFilm & { color: string };

const KAPAK_POSTER = 60;
const ERIME_ENCOK = 120;
const ERIME_SADE = 48;
const MIN_POSTER = 12;

/** Poster görseli (kendi servisimizden; yüklenemezse kaldırılır). */
function afis(f: { poster_id?: number | null }, boyut: 'w92' | 'w185' = 'w92'): HTMLImageElement {
  const img = h('img', {
    src: posterUrl(f.poster_id!, boyut),
    alt: '',
    width: boyut === 'w92' ? 92 : 185,
    height: boyut === 'w92' ? 138 : 278,
    loading: 'eager',
    decoding: 'async',
    crossorigin: 'anonymous',
  });
  img.addEventListener('error', () => img.remove(), { once: true });
  return img;
}

export function posterliFilmler(st: Stats): MozaikFilm[] {
  return (st.poster_mozaik?.films ?? []).filter((f) => f.poster_id);
}

/** Renk sırasına dizilmiş dikey şeritler; slayt genişliğini kenardan kenara kaplar. */
export function spektrumBandi(sirali: Renkli[], enCok = 160, sinif = ''): { el: HTMLElement; seritler: { el: HTMLElement; film: Renkli }[] } {
  const secilen = seritSec(sirali, enCok);
  const seritler = secilen.map((film) => ({ el: renkKutusu('sp-s', film.color), film }));
  const el = h('div', { class: `spektrum ${sinif}`.trim(), 'aria-hidden': 'true' }, ...seritler.map((s) => s.el));
  return { el, seritler };
}

// ---------- 1. kapak ----------
export function kapakSlayt(b: Baglam): Slayt {
  const { st } = b;
  const posterli = posterliFilmler(st);
  const renkli = spektrumSirala(posterli) as Renkli[];
  const bant = renkli.length >= 5 ? spektrumBandi(renkli, 160, 'kapak-bant') : null;
  const projeFilmler = tohumluKaristir(posterli, st.year).slice(0, KAPAK_POSTER);
  const projeVar = projeFilmler.length >= MIN_POSTER;

  const kollar = [h('div', { class: 'proj-kol' }), h('div', { class: 'proj-kol' }), h('div', { class: 'proj-kol' })];
  const renkKutulari: HTMLElement[] = [];
  if (projeVar) {
    projeFilmler.forEach((f, i) => {
      const renk = renkKutusu('proj-renk', f.color ?? '#3a3a3a');
      renkKutulari.push(renk);
      kollar[i % 3].append(h('div', { class: 'proj-p' }, afis(f), renk));
    });
  }
  const proj = projeVar ? h('div', { class: 'proj', 'aria-hidden': 'true' }, ...kollar) : null;

  const ad = st.username || t('kapak_zip_adi');
  const el = slaytKok(
    'kapak',
    proj,
    ic(
      (() => {
        const m = h('p', { class: 't-ara marka-kucuk' }, t('s_kapak_marka'));
        m.setAttribute('data-g', '');
        return m;
      })(),
      kelime(ad, 'kapak-ad'),
      (() => {
        const y = h('p', { class: 't-baslik kapak-yil' }, String(st.year));
        y.setAttribute('data-g', '');
        return y;
      })(),
      metin(tn('kapak_film', st.unique_films)),
      metin(t('kapak_kayit', { n: sayi(st.entries) }), 'soluk'),
    ),
    bant?.el ?? null,
  );

  return {
    anahtar: 'kapak',
    el,
    tema: b.tema,
    oynat: async (o) => {
      if (!proj || !bant) {
        varsayilanGiris(el)(o);
        return;
      }
      const yuk = el.clientHeight;
      const hiz = o.sade ? 1700 : 2400;
      kollar.forEach((kol, i) => {
        const fark = Math.max(0, kol.scrollHeight - yuk);
        const [a, z] = i % 2 === 0 ? [0, -fark] : [-fark, 0];
        void o.oyna(kol, [{ transform: `translateY(${a}px)` }, { transform: `translateY(${z}px)` }], { duration: hiz, easing: 'cubic-bezier(0.1, 0.8, 0.2, 1)', fill: 'both' });
      });
      renkKutulari.forEach((k, i) => void o.oyna(k, [{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: hiz - 250 + (i % 20) * 12, easing: 'linear', fill: 'both' }));
      const toplam = hiz + 1200;
      void o.oyna(
        proj,
        [
          { visibility: 'visible', opacity: 1, offset: 0 },
          { visibility: 'visible', opacity: 1, offset: (hiz + 450) / toplam },
          { visibility: 'visible', opacity: 0, offset: 1 },
        ],
        { duration: toplam, easing: 'linear' },
      );
      void o.oyna(bant.el, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 750, delay: hiz + 350, easing: EASE_CIKIS });
      o.girisSirali(el.querySelectorAll('[data-g]'), hiz + 650);
    },
  };
}

// ---------- 2. renkler ----------
/** Aynı ada düşen renkler "açık/koyu" ile ayrılır (açıklığa göre; en açık "açık", en koyu "koyu"). */
export function paletAdlari(renkler: { hex: string; name?: string | null }[]): string[] {
  const ad = (c: { hex: string; name?: string | null }): string => (c.name ? renkAdi(c.name) : c.hex.toUpperCase());
  return renkler.map((c, i) => {
    const ayni = renkler.map((x, j) => ({ x, j })).filter(({ x }) => !!c.name && x.name === c.name);
    if (ayni.length < 2) return ad(c);
    const l = hexHsl(c.hex)[2];
    const sirali = [...ayni].sort((a, b) => hexHsl(a.x.hex)[2] - hexHsl(b.x.hex)[2]);
    const sira = sirali.findIndex((e) => e.j === i);
    return sira === 0 ? t('renk_koyu', { ad: ad(c) }) : sira === sirali.length - 1 && l >= 0 ? t('renk_acik', { ad: ad(c) }) : ad(c);
  });
}

export function renklerSlayt(b: Baglam): Slayt | null {
  const { st, palet, tema } = b;
  const p = st.yilin_paleti;
  const posterli = posterliFilmler(st);
  const renkli = spektrumSirala(posterli) as Renkli[];
  if (!p || p.colors.length < 3 || renkli.length < 8) return null;

  const baskin = p.colors[0];
  const adlar = paletAdlari(p.colors.slice(0, 5));
  const ad = adlar[0];
  const sozcuk = `${ad}${t('s_renk_nokta')}`;
  const kelimeRengi = buyukMetinRengi(tema.zemin, baskin.hex, palet);

  const harfler = Array.from(sozcuk).map((c) => h('span', { class: 'harf', 'aria-hidden': 'true' }, c));
  const sozcukEl = h('h2', { class: `t-kelime ${Array.from(sozcuk).length <= 8 ? 'kelime-2' : Array.from(sozcuk).length <= 11 ? 'kelime-3' : 'kelime-4'} renk-kelime`, 'aria-label': sozcuk }, ...harfler);
  sozcukEl.setAttribute('data-g', '');
  degisken(sozcukEl, 'color', kelimeRengi);
  const sonraMetni = t('s_renk_sonra');

  const bant = spektrumBandi(renkli, 160, 'renk-bant');
  const liste = h(
    'ul',
    { class: 'renk-liste', 'aria-label': t('s_renk_liste') },
    ...p.colors.slice(0, 5).map((c, ci) => {
      const li = h('li', { class: 'renk-oge' }, renkKutusu('renk-orn', c.hex), h('span', { class: 'renk-ad' }, adlar[ci]), h('span', { class: 'renk-n' }, tn('palet_oy', c.films)));
      li.setAttribute('data-g', '');
      return li;
    }),
  );
  const gecis = h('div', { class: 'bg-gecis', 'aria-hidden': 'true' });

  const el = slaytKok(
    'renkler',
    gecis,
    ic(
      ara(t('s_renk_once')),
      sozcukEl,
      sonraMetni ? baslik(sonraMetni) : null,
      liste,
      srMetin(t('s_renk_etiket')),
    ),
    bant.el,
    dipnot(
      t('mozaik_dipnot', {
        none: sayi((st.poster_mozaik?.films.length ?? 0) - posterli.length),
        voters: sayi(p.voters),
        gray: sayi(p.gray_films),
        nocolor: sayi(p.without_color),
      }),
    ),
  );

  return {
    anahtar: 'renkler',
    el,
    tema,
    oynat: async (o) => {
      const kok = el.getBoundingClientRect();
      const sade = o.sade;
      const enCok = sade ? ERIME_SADE : ERIME_ENCOK;
      const hedefler = bant.seritler.map((s) => ({ s, r: s.el.getBoundingClientRect() }));
      const uyeler = seritSec(hedefler, Math.min(enCok, hedefler.length));
      const rast = tohumluRastgele(st.year * 31 + hedefler.length);

      const katman = h('div', { class: 'erime-katman', 'aria-hidden': 'true' });
      el.append(katman);
      o.son(() => katman.remove());

      const PW = 46;
      const PH = 69;
      const alanY0 = kok.height * 0.16;
      const alanY1 = Math.max(alanY0 + 40, hedefler[0].r.top - kok.top - PH);
      const sure = sade ? 1500 : 2200;
      const bekleyen: Promise<boolean>[] = [];
      const oyna = (...a: Parameters<Oynatici['oyna']>): void => void bekleyen.push(o.oyna(...a));
      uyeler.forEach(({ s, r }, i) => {
        const kutu = h('div', { class: 'erime-p' }, afis(s.film), renkKutusu('erime-renk', s.film.color));
        kutu.style.width = `${PW}px`;
        kutu.style.height = `${PH}px`;
        katman.append(kutu);
        const hx = (kok.width - PW) * (0.1 + 0.8 * rast());
        const hy = alanY0 + (alanY1 - alanY0) * rast();
        const rot = (rast() - 0.5) * 50;
        const tx = r.left - kok.left;
        const ty = r.top - kok.top;
        const sx = r.width / PW;
        const sy = r.height / PH;
        // doğal hâl (animasyon bitince): şeridin yerinde; şeritler zaten oradadır, katman kaldırılır
        kutu.style.transform = `translate(${tx}px, ${ty}px) scale(${sx}, ${sy})`;
        const gecikme = i * (sade ? 10 : 8);
        oyna(
          kutu,
          [
            { transform: `translate(${hx}px, ${hy}px) rotate(${rot}deg) scale(1)`, opacity: 0, offset: 0 },
            { opacity: 1, offset: 0.12 },
            { transform: `translate(${hx}px, ${hy}px) rotate(${rot}deg) scale(1)`, offset: 0.3, opacity: 1 },
            { transform: `translate(${tx}px, ${ty}px) rotate(0deg) scale(${sx}, ${sy})`, opacity: 1, offset: 1 },
          ],
          { duration: sure, delay: gecikme, easing: EASE_CIKIS, fill: 'both' },
        );
        const imgEl = kutu.querySelector('img');
        const rk = kutu.querySelector('.erime-renk');
        oyna(imgEl, [{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], { duration: sure, delay: gecikme, easing: 'linear', fill: 'both' });
        oyna(rk, [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: sure, delay: gecikme, easing: 'linear', fill: 'both' });
      });
      const bitis = sure + uyeler.length * (sade ? 10 : 8);
      // gerçek şeritler, uçan posterler yerine oturunca belirir
      void o.oyna(bant.el, [{ opacity: 0 }, { opacity: 0, offset: 0.999 }, { opacity: 1 }], { duration: bitis + 150, easing: 'linear' });
      // zemin: koyu başlangıç tonundan kullanıcı rengine yumuşak geçiş
      void o.oyna(gecis, [{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: bitis + 900, easing: EASE_YUMUSAK, fill: 'both' });
      // kelime harf harf, spektrum tamamlanınca
      const harfBasla = bitis + 150;
      harfler.forEach((hf, i) => void o.oyna(hf, [{ opacity: 0, transform: 'translateY(45%)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 520, delay: harfBasla + i * 75, easing: EASE_YAY }));
      o.girisSirali(el.querySelectorAll('[data-g]:not(.renk-kelime)'), 200);
      // uçan posterler yerine oturduktan sonra katman kaldırılır (altındaki gerçek şeritler zaten aynı)
      const sonuclar = await Promise.all(bekleyen);
      if (sonuclar.every(Boolean)) katman.remove();
    },
  };
}
