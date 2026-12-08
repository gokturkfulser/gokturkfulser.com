// Ödüller ("zarf": her dokunuş bir sonraki ödülü açar) ve Jenerik + kapanış ("gerçek jenerik yukarı akar,
// sonunda özet, paylaş/indir/ham veri") slaytları.
import { h } from './dom.ts';
import { atifBlogu, markaYazisi } from './atif.ts';
import { ulkeAdi } from './bicim.ts';
import { EASE_YAY, EASE_YUMUSAK } from './hareket.ts';
import { filmAdi, odulSatirlari, ozetSayilari } from './ozet-veri.ts';
import { paylasBlogu } from './paylas.ts';
import { posterKutu } from './poster.ts';
import { buyuk, sayi, t } from './metinler.ts';
import { ara, baslik, dipnot, ic, metin, slaytKok, srMetin, varsayilanGiris, type Baglam, type Slayt } from './slayt.ts';
import { ana } from './yollar.ts';

// ---------- 15. ödüller ----------
export function odullerSlayt(b: Baglam): Slayt | null {
  const { st } = b;
  const o = st.oduller;
  const satirlar = odulSatirlari(st);
  if (!o || satirlar.length === 0) return null;

  const kartlar = satirlar.map((a) => {
    const li = h(
      'li',
      { class: 'odul' },
      h('h3', { class: 't-baslik odul-etiket' }, a.etiket),
      h('div', { class: 'odul-govde' }, posterKutu(a.odul.film, 'w185', 'odul-p', true), h('div', { class: 'odul-yazi' }, h('p', { class: 'odul-film' }, filmAdi(a.odul.film)), h('p', { class: 't-metin odul-gerekce' }, a.gerekce))),
    );
    return li;
  });
  const liste = h('ol', { class: 'odul-liste' }, ...kartlar);
  const kapak = h('div', { class: 'zarf-kapak' });
  const zarf = h('div', { class: 'zarf', 'aria-hidden': 'true', 'data-etiket': t('s_odul_zarf') }, h('div', { class: 'zarf-arka' }), kapak, h('div', { class: 'zarf-on' }));
  const ipucu = h('p', { class: 't-metin odul-ipucu', role: 'status' }, t('s_odul_dokun'));
  const x = o.excluded;
  let sira = 0;

  const goster = (k: number): void => {
    kartlar.forEach((li, j) => (li.hidden = j !== k));
    ipucu.hidden = k >= kartlar.length - 1;
  };

  const el = slaytKok(
    'oduller',
    ic(ara(t('s_odul_ara')), h('div', { class: 'zarf-sahne' }, liste, zarf), ipucu, srMetin(t('odul_baslik'))),
    dipnot(t('odul_dipnot', { unrated: sayi(x['unrated'] ?? 0), no_runtime: sayi(x['no_runtime'] ?? 0), no_release_date: sayi(x['no_release_date'] ?? 0), short: sayi(x['short_films'] ?? 0) })),
  );
  goster(0);

  return {
    anahtar: 'oduller',
    el,
    tema: b.tema,
    sifirla: () => {
      sira = 0;
      goster(0);
    },
    oynat: async (o2) => {
      const ilk = kartlar[0];
      o2.girisSirali(el.querySelectorAll('.t-ara'), 0);
      void o2.oyna(zarf, [{ opacity: 0, transform: 'translateY(40px) scale(0.92)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }], { duration: 650, delay: 250 });
      void o2.oyna(kapak, [{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(180deg)' }], { duration: 650, delay: 900, easing: EASE_YUMUSAK });
      void o2.oyna(ilk, [{ opacity: 0, transform: 'translateY(70px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 700, delay: 1350, easing: EASE_YAY });
      o2.girisSirali(ilk.querySelectorAll('.odul-p, .odul-film, .odul-gerekce'), 1900);
      void o2.oyna(ipucu, [{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 2300 });
    },
    dokun: (o2) => {
      if (sira >= kartlar.length - 1) return false;
      const onceki = kartlar[sira];
      sira += 1;
      const yeni = kartlar[sira];
      const hedef = sira;
      if (o2.azHareket) {
        goster(hedef);
        return true;
      }
      o2.baslat(async (x2) => {
        x2.son(() => goster(hedef));
        yeni.hidden = false;
        ipucu.hidden = hedef >= kartlar.length - 1;
        void x2.oyna(onceki, [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-36px)' }], { duration: 280, fill: 'both' });
        void x2.oyna(zarf, [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(6px) scale(0.985)', offset: 0.3 }, { transform: 'translateY(0) scale(1)' }], { duration: 420 });
        const bitti = await x2.oyna(yeni, [{ opacity: 0, transform: 'translateY(70px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 620, delay: 180, easing: EASE_YAY, fill: 'both' });
        if (bitti) goster(hedef);
      });
      return true;
    },
  };
}

// ---------- 16. jenerik + kapanış ----------
function krBlok(etiket: string, adlar: string[]): HTMLElement {
  return h('div', { class: 'kr-blok' }, h('p', { class: 'kr-baslik' }, buyuk(etiket)), ...adlar.map((a) => h('p', { class: 'kr-ad' }, a)));
}

export function jenerikSlayt(b: Baglam): Slayt {
  const { st, yol } = b;
  const kullanici = st.username || t('kapak_zip_adi');
  const yonetmenler = (st.jenerik?.directors ?? []).slice(0, 10).map((k) => k.name);
  const oyuncular = (st.jenerik?.cast ?? []).slice(0, 12).map((k) => k.name);
  const ulkeler = Object.keys(st.ulkeler?.countries ?? {})
    .slice(0, 8)
    .map(ulkeAdi);
  const bloklar: HTMLElement[] = [h('div', { class: 'kr-blok' }, h('p', { class: 'kr-baslik' }, buyuk(t('s_jenerik_ad'))), h('p', { class: 'kr-baslik-ad' }, kullanici))];
  if (yonetmenler.length) bloklar.push(krBlok(t('s_jenerik_yonetmen'), yonetmenler));
  if (oyuncular.length) bloklar.push(krBlok(t('s_jenerik_oyuncu'), oyuncular));
  if (ulkeler.length) bloklar.push(krBlok(t('s_jenerik_ulke'), ulkeler));
  bloklar.push(h('div', { class: 'kr-blok kr-son' }, h('p', { class: 'kr-son-yazi' }, t('s_jenerik_son'))));
  const jenerikVar = yonetmenler.length + oyuncular.length + ulkeler.length > 0;
  const sutun = h('div', { class: 'kr-sutun' }, ...bloklar);
  const akis = h('div', { class: 'jenerik-akis', 'aria-hidden': 'true', 'data-etiket': t('s_jenerik_etiket') }, sutun);

  const sayilar = ozetSayilari(st);
  const ozet = h(
    'dl',
    { class: 'ozet-kart' },
    ...sayilar.map(([n, e]) => {
      const oge = h('div', { class: 'ozet-oge' }, h('dt', null, e), h('dd', { class: 'ozet-sayi' }, n));
      oge.setAttribute('data-g', '');
      return oge;
    }),
  );
  const eylemler = h('p', { class: 'eylemler' }, h('a', { href: ana(), class: 'kapanis-baglanti' }, t('kapanis_basa')), h('a', { href: `${yol}/ham`, class: 'kapanis-baglanti' }, t('kapanis_ham')));
  const paylas = paylasBlogu(st, eylemler);
  paylas.setAttribute('data-g', '');

  const el = slaytKok(
    'jenerik',
    jenerikVar ? akis : null,
    ic(baslik(t('kapanis_baslik', { year: st.year })), metin(kullanici, 'soluk'), ozet, paylas, (() => {
      const m = markaYazisi(true);
      m.setAttribute('data-g', '');
      return m;
    })(), (() => {
      const a = atifBlogu();
      a.setAttribute('data-g', '');
      return a;
    })()),
  );

  return {
    anahtar: 'jenerik',
    el,
    tema: b.tema,
    oynat: async (o) => {
      if (!jenerikVar) {
        varsayilanGiris(el)(o);
        return;
      }
      const yuk = el.clientHeight;
      const kolH = sutun.offsetHeight;
      const hiz = o.sade ? 190 : 150; // px/sn
      const sure = Math.min(8500, Math.max(5000, ((yuk + kolH) / hiz) * 1000));
      void o.oyna(akis, [{ visibility: 'visible' }, { visibility: 'visible' }], { duration: sure });
      void o.oyna(sutun, [{ transform: `translateY(${yuk}px)` }, { transform: `translateY(${-kolH}px)` }], { duration: sure, easing: 'linear', fill: 'both' });
      o.girisSirali(el.querySelectorAll('[data-g]'), sure - 350);
    },
  };
}
