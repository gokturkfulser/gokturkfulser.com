// Ödüller (perdeli sahneler: her dokunuş bir sonraki ödülü açar) ve Jenerik + kapanış ("gerçek jenerik yukarı akar,
// sonunda özet, paylaş/indir/ham veri") slaytları.
import { h } from './dom.ts';
import { atifBlogu, markaYazisi } from './atif.ts';
import { ulkeAdi } from './bicim.ts';
import { EASE_CIKIS, EASE_YAY, EASE_YUMUSAK, type Oynatici } from './hareket.ts';
import { filmAdi, odulSatirlari, ozetSayilari } from './ozet-veri.ts';
import { paylasBlogu } from './paylas.ts';
import { posterKutu } from './poster.ts';
import { buyuk, sayi, t } from './metinler.ts';
import { ara, baslik, dipnot, ic, metin, slaytKok, srMetin, varsayilanGiris, type Baglam, type Slayt } from './slayt.ts';
import { tokenOku } from './api.ts';
import { ana } from './yollar.ts';

// ---------- 15. ödüller ----------
// Her ödül tam ekran bir "sahne": üstte "And the award goes to…", ortada büyük poster, altında dev ödül adı ve film
// adı, en altta 1/5 noktaları. Sahne iki yandan kayan velvet perdeyle açılır; her dokunuş perdeyi kapatıp
// bir sonraki ödülü açar, son ödülden sonra slayt geçer.
export function odullerSlayt(b: Baglam): Slayt | null {
  const { st } = b;
  const o = st.oduller;
  const satirlar = odulSatirlari(st);
  if (!o || satirlar.length === 0) return null;

  const sahneler = satirlar.map((a) =>
    h(
      'li',
      { class: 'odul' },
      h('div', { class: 'odul-afis' }, posterKutu(a.odul.film, 'w185', 'odul-p', true)),
      h('h3', { class: 'odul-ad' }, a.etiket),
      h('p', { class: 'odul-film' }, filmAdi(a.odul.film)),
      h('p', { class: 't-metin soluk odul-gerekce' }, a.gerekce),
    ),
  );
  const liste = h('ol', { class: 'odul-liste' }, ...sahneler);
  const ara1 = ara(t('s_odul_ara'));
  const noktalar = satirlar.map(() => h('li', { class: 'odul-nokta' }));
  const ilerleme = h('ol', { class: 'odul-noktalar', 'aria-hidden': 'true' }, ...noktalar);
  const sol = h('div', { class: 'perde perde-sol', 'aria-hidden': 'true' });
  const sag = h('div', { class: 'perde perde-sag', 'aria-hidden': 'true' });
  const ipucu = h('p', { class: 't-metin odul-ipucu', role: 'status' }, t('s_odul_dokun'));
  const x = o.excluded;
  let sira = 0;

  const goster = (k: number): void => {
    sahneler.forEach((li, j) => (li.hidden = j !== k));
    noktalar.forEach((n, j) => n.classList.toggle('acik', j <= k));
    ipucu.hidden = k >= sahneler.length - 1;
  };

  const el = slaytKok(
    'oduller',
    ic(ara1, liste, ilerleme, ipucu, srMetin(t('odul_baslik'))),
    sol,
    sag,
    dipnot(t('odul_dipnot', { unrated: sayi(x['unrated'] ?? 0), no_runtime: sayi(x['no_runtime'] ?? 0), no_release_date: sayi(x['no_release_date'] ?? 0), short: sayi(x['short_films'] ?? 0) })),
  );
  goster(0);

  // perde kapalı = translateX(0); açık hâl CSS'te (ekran dışı) ve slaytın doğal hâlidir. Kapanış ile açılış arasında
  // ekran çizilmez (aynı mikro görev); açılışın backwards dolgusu kapalı hâli tutar.
  const kapat = (x2: Oynatici, sure: number): Promise<boolean> => {
    void x2.oyna(sol, [{ transform: 'translateX(-101%)' }, { transform: 'translateX(0)' }], { duration: sure, easing: EASE_YUMUSAK });
    return x2.oyna(sag, [{ transform: 'translateX(101%)' }, { transform: 'translateX(0)' }], { duration: sure, easing: EASE_YUMUSAK });
  };
  const ac = (x2: Oynatici, sure: number, gecikme = 0): Promise<boolean> => {
    void x2.oyna(sol, [{ transform: 'translateX(0)' }, { transform: 'translateX(-101%)' }], { duration: sure, delay: gecikme, easing: EASE_CIKIS, fill: 'backwards' });
    return x2.oyna(sag, [{ transform: 'translateX(0)' }, { transform: 'translateX(101%)' }], { duration: sure, delay: gecikme, easing: EASE_CIKIS, fill: 'backwards' });
  };
  const sahneGirisi = (x2: Oynatici, s: HTMLElement, gecikme: number): void => {
    void x2.oyna(s.querySelector('.odul-afis'), [{ opacity: 0, transform: 'translateY(40px) scale(0.92)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }], { duration: 800, delay: gecikme, easing: EASE_YAY });
    x2.girisSirali(s.querySelectorAll('.odul-ad, .odul-film, .odul-gerekce'), gecikme + 450);
  };

  return {
    anahtar: 'oduller',
    el,
    tema: b.tema,
    sifirla: () => {
      sira = 0;
      goster(0);
    },
    oynat: async (o2) => {
      o2.girisSirali([ara1], 0);
      void o2.oyna(ilerleme, [{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 900 });
      void o2.oyna(ipucu, [{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 2300 });
      // perdeler baştan kapalı; sahneyi açar gibi kayarak açılır
      void ac(o2, 1100, 350);
      sahneGirisi(o2, sahneler[0], 900);
    },
    dokun: (o2) => {
      if (sira >= sahneler.length - 1) return false;
      sira += 1;
      const hedef = sira;
      if (o2.azHareket) {
        goster(hedef);
        return true;
      }
      o2.baslat(async (x2) => {
        x2.son(() => goster(hedef));
        if (!(await kapat(x2, 380))) return;
        goster(hedef);
        sahneGirisi(x2, sahneler[hedef], 350);
        await ac(x2, 800, 80);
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
  const snapId = /\/z\/([A-Za-z0-9_-]{8,64})\/\d+/.exec(yol)?.[1];
  const eylemler = (): HTMLElement => h(
    'p',
    { class: 'eylemler' },
    h('a', { href: ana(), class: 'kapanis-baglanti' }, t('kapanis_basa')),
    h('a', { href: `${yol}/ham`, class: 'kapanis-baglanti' }, t('kapanis_ham')),
    // silme anahtarı yalnızca yüklenen tarayıcıdadır; yoksa bağlantı gösterilmez
    snapId && tokenOku(snapId) ? h('a', { href: `${yol}/ham`, class: 'kapanis-baglanti' }, t('kapanis_sil')) : null,
  );
  const paylas = b.disa ? null : paylasBlogu(st, yol, eylemler());
  paylas?.setAttribute('data-g', '');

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
