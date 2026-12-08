// Kişiler slaytı: "Yılın yönetmeni" ve "Yılın oyuncusu". Her bölümde büyük yuvarlak portre, ad, film sayısı ve
// ortalama puan, o yıl izlenen filmlerinin poster şeridi (en çok 5, fazlası "+N") ve kısa başlık listesi.
// Altta ikinci/üçüncü kişiler küçük portre + ad + film sayısıyla tek satırda. Portre kendi servisimizden
// (`/people/<id>/w185.jpg`); portresi olmayan kişi için baş harfli yuvarlak.
import { portreUrl, type Kisi, type KisiOzet } from './api.ts';
import { puan } from './bicim.ts';
import { h } from './dom.ts';
import { srTablo } from './grafik.ts';
import { filmAdi } from './ozet-veri.ts';
import { tn, t } from './metinler.ts';
import { baslangicHarfleri, posterKutu } from './poster.ts';
import { ara, dipnot, ic, slaytKok, varsayilanGiris, type Baglam, type Slayt } from './slayt.ts';

export const POSTER_SERIT_MAX = 5;

const veri = <T extends Element>(el: T): T => {
  el.setAttribute('data-g', '');
  return el;
};

/** Yuvarlak portre: servis portreyi biliyorsa görsel, yoksa (ya da yüklenemezse) baş harfler. */
export function portre(k: { name: string; person_id?: number | null; has_portrait?: boolean }, sinif: string): HTMLElement {
  const harfler = (): HTMLElement => h('div', { class: `portre portre-harf ${sinif}`, 'aria-hidden': 'true' }, h('span', null, baslangicHarfleri(k.name)));
  if (!k.person_id || !k.has_portrait) return harfler();
  const img = h('img', {
    class: `portre ${sinif}`,
    src: portreUrl(k.person_id),
    alt: '',
    width: 185,
    height: 185,
    loading: 'eager',
    decoding: 'async',
    crossorigin: 'anonymous',
  });
  img.addEventListener('error', () => img.replaceWith(harfler()), { once: true });
  return img;
}

function bolum(etiket: string, k: Kisi): HTMLElement {
  const ort = k.avg_rating === null ? t('kisi_ort_yok') : t('kisi_ort', { avg: puan(k.avg_rating) });
  const gorunen = k.film_refs.slice(0, POSTER_SERIT_MAX);
  const fazla = k.film_refs.length - gorunen.length;
  const serit = h(
    'div',
    { class: 'kisi-serit', 'aria-hidden': 'true' },
    ...gorunen.map((f) => posterKutu(f, 'w92', 'kisi-p')),
    fazla > 0 ? h('span', { class: 'kisi-fazla' }, `+${fazla}`) : null,
  );
  return veri(
    h(
      'div',
      { class: 'kisi-bolum' },
      h('p', { class: 't-ara' }, etiket),
      h('div', { class: 'kisi-baslik' }, portre(k, 'kisi-portre'), h('div', { class: 'kisi-bilgi' }, h('p', { class: 't-baslik kisi-ad' }, k.name), h('p', { class: 't-metin soluk kisi-sayi' }, `${tn('kisi_film', k.films)} · ${ort}`))),
      serit,
      h('p', { class: 'kisi-filmler soluk' }, gorunen.map((f) => f.title).join(' · ')),
    ),
  );
}

function digerleri(liste: KisiOzet[]): HTMLElement | null {
  if (liste.length === 0) return null;
  return veri(
    h(
      'ul',
      { class: 'kisi-diger' },
      ...liste.slice(0, 2).map((k) => h('li', null, portre(k, 'kisi-mini'), h('span', { class: 'kisi-diger-ad' }, k.name), h('span', { class: 'soluk kisi-diger-n' }, tn('kisi_film', k.films)))),
    ),
  );
}

export function kisilerSlayt(b: Baglam): Slayt {
  const k = b.st.kisiler!;
  const bolumler: HTMLElement[] = [];
  if (k.yonetmen) bolumler.push(h('section', { class: 'kisi-kol' }, bolum(t('kisi_yonetmen'), k.yonetmen), digerleri(k.yonetmen_diger ?? [])));
  if (k.oyuncu) bolumler.push(h('section', { class: 'kisi-kol' }, bolum(t('kisi_oyuncu'), k.oyuncu), digerleri(k.oyuncu_diger ?? [])));
  const tum = [k.yonetmen, k.oyuncu].filter((x): x is Kisi => !!x);
  const el = slaytKok(
    'kisiler',
    ic(
      ara(t('s_kisi_ara')),
      h('div', { class: 'kisi-izgara' }, ...bolumler),
      srTablo(
        t('kisi_baslik'),
        ['', 'film'],
        tum.flatMap((x) => x.film_refs.map((f) => [x.name, filmAdi(f)])),
      ),
    ),
    dipnot(t('kisi_dipnot')),
  );
  return { anahtar: 'kisiler', el, tema: b.tema, oynat: varsayilanGiris(el) };
}
