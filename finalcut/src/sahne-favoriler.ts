// Favoriler ("poster avı"): karışık poster ızgarası, koyu örtü + spot ışığı gezinir, 5'inci favoriyi bulur,
// poster büyüyüp kürsüdeki yerine uçar; sonra 4, 3, 2, 1. Doğal (son) hâl: kürsü + sıralı liste.
import type { Favori } from './api.ts';
import { posterUrl } from './api.ts';
import { puan } from './bicim.ts';
import { h } from './dom.ts';
import { EASE_CIKIS, EASE_YAY, EASE_YUMUSAK, tohumluKaristir, tohumluRastgele } from './hareket.ts';
import { filmAdi } from './ozet-veri.ts';
import { posterKutu } from './poster.ts';
import { posterliFilmler } from './sahne-kapak.ts';
import { t } from './metinler.ts';
import { ara, ic, slaytKok, srMetin, varsayilanGiris, type Baglam, type Slayt } from './slayt.ts';

const KOLON = 5;

export function favorilerSlayt(b: Baglam): Slayt | null {
  const { st } = b;
  const liste = st.favoriler?.films;
  if (!liste || liste.length < 3) return null;
  const favs: Favori[] = liste.slice(0, 5);

  const slotlar = favs.map((f, i) => {
    const rozet = h('span', { class: 'fav-rozet', 'aria-hidden': 'true' }, String(i + 1));
    return h('figure', { class: `fav-slot ${i === 0 ? 'fav-bir' : 'fav-kucuk'}` }, posterKutu(f, i === 0 ? 'w185' : 'w92', 'fav-p'), rozet);
  });
  const kucukler = h('div', { class: 'fav-kucukler' }, ...slotlar.slice(1));
  const podyum = h('div', { class: 'fav-podyum' }, slotlar[0], kucukler);
  const baslikEl = h('p', { class: 'fav-yakala t-baslik', 'aria-hidden': 'true' }, '');
  const sahne = h('div', { class: 'fav-sahne' }, podyum, baslikEl);
  const satirlar = favs.map((f, i) => {
    const li = h('li', { class: 'fav-satir' }, h('span', { class: 'fav-s-no' }, String(i + 1)), h('span', { class: 'fav-s-ad' }, filmAdi(f)), h('span', { class: 'fav-s-puan' }, t('s_fav_puan', { rating: puan(f.rating) })));
    li.setAttribute('data-g', '');
    return li;
  });
  const listeEl = h('ol', { class: 'fav-liste', 'aria-label': t('s_fav_etiket') }, ...satirlar);
  const anaAra = ara(t('s_fav_ara', { year: st.year }));

  const el = slaytKok('favoriler', ic(anaAra, sahne, listeEl, srMetin(t('s_fav_etiket'))));

  const yedekler = posterliFilmler(st).filter((f) => !favs.some((x) => x.poster_id === f.poster_id));

  return {
    anahtar: 'favoriler',
    el,
    tema: b.tema,
    oynat: async (o) => {
      const wr = sahne.getBoundingClientRect();
      if (yedekler.length < 8 || wr.width < 120 || wr.height < 120) {
        varsayilanGiris(el)(o);
        return;
      }
      const sade = o.sade;
      const rast = tohumluRastgele(st.year * 17 + favs.length);
      // ızgara: sahne alanını dolduran KOLON sütun, posterler 2:3
      const hucreW = (wr.width - (KOLON - 1) * 4) / KOLON;
      const hucreH = hucreW * 1.5;
      const satir = Math.max(2, Math.floor((wr.height + 4) / (hucreH + 4)));
      const toplam = KOLON * satir;
      const favSayisi = favs.length;
      const yuvaIdx = tohumluKaristir(Array.from({ length: toplam }, (_, i) => i), st.year + 3).slice(0, favSayisi);
      const kalanlar = tohumluKaristir(yedekler, st.year + 11);
      const hucreler: { f: { poster_id?: number | null }; fav: number }[] = [];
      let yi = 0;
      for (let i = 0; i < toplam; i++) {
        const k = yuvaIdx.indexOf(i);
        if (k >= 0) hucreler.push({ f: favs[k], fav: k });
        else hucreler.push({ f: kalanlar[yi++ % kalanlar.length], fav: -1 });
      }
      const ucuncu = sade ? Math.min(toplam, 15) : toplam; // sade: daha az poster
      const katman = h('div', { class: 'fav-av', 'aria-hidden': 'true' });
      katman.style.setProperty('--kol', String(KOLON));
      const hucreEl = hucreler.map(({ f }, i) => {
        const hc = h('div', { class: 'fav-hucre' });
        if (i < ucuncu || hucreler[i].fav >= 0) {
          const img = h('img', { src: posterUrl(f.poster_id!, 'w92'), alt: '', width: 92, height: 138, loading: 'eager', decoding: 'async', crossorigin: 'anonymous' });
          img.addEventListener('error', () => img.remove(), { once: true });
          hc.append(img);
        }
        katman.append(hc);
        return hc;
      });
      const spotD = hucreW * 2.6;
      const spot = h('div', { class: 'fav-spot' });
      spot.style.width = `${spotD}px`;
      spot.style.height = `${spotD}px`;
      katman.append(spot);
      sahne.append(katman);
      o.son(() => katman.remove());
      slotlar.forEach((sl) => (sl.style.visibility = 'hidden'));
      o.son(() => slotlar.forEach((sl) => (sl.style.visibility = '')));

      listeEl.style.visibility = 'hidden'; // cevap, avdan önce görünmesin
      o.son(() => (listeEl.style.visibility = ''));
      o.girisSirali([anaAra], 0);
      await o.oyna(katman, [{ opacity: 0 }, { opacity: 1 }], { duration: 350, fill: 'both' });
      if (o.bitti) return;

      const merkez = (i: number): { x: number; y: number } => {
        const r = hucreEl[i].getBoundingClientRect();
        return { x: r.left - wr.left + r.width / 2, y: r.top - wr.top + r.height / 2 };
      };
      let konum = { x: wr.width / 2, y: wr.height / 2 };
      const git = async (hedef: { x: number; y: number }, sure: number): Promise<boolean> => {
        const a = `translate(${konum.x - spotD / 2}px, ${konum.y - spotD / 2}px)`;
        const z = `translate(${hedef.x - spotD / 2}px, ${hedef.y - spotD / 2}px)`;
        konum = hedef;
        spot.style.transform = z;
        return o.oyna(spot, [{ transform: a }, { transform: z }], { duration: sure, easing: EASE_YUMUSAK, fill: 'both' });
      };
      spot.style.transform = `translate(${konum.x - spotD / 2}px, ${konum.y - spotD / 2}px)`;

      // 5 → 1 (liste sırası tersine)
      for (let k = favs.length - 1; k >= 0; k--) {
        const f = favs[k];
        const hedefHucre = yuvaIdx[k];
        const birinci = k === 0;
        // spot önce rastgele bir hücreye uğrar, sonra favoriyi bulur
        const uyg = Math.floor(rast() * toplam);
        if (!(await git(merkez(uyg), birinci ? 300 : 200))) return;
        if (!(await git(merkez(hedefHucre), birinci ? 380 : 240))) return;

        const r = hucreEl[hedefHucre].getBoundingClientRect();
        const slot = slotlar[k];
        const sr = slot.getBoundingClientRect();
        const bx = r.left - wr.left;
        const by = r.top - wr.top;
        const flier = h('div', { class: 'fav-ucan' }, h('img', { src: posterUrl(f.poster_id!, 'w185'), alt: '', width: 185, height: 278, decoding: 'async', crossorigin: 'anonymous' }));
        flier.style.width = `${r.width}px`;
        flier.style.height = `${r.height}px`;
        sahne.append(flier);
        o.son(() => flier.remove());
        hucreEl[hedefHucre].style.visibility = 'hidden';
        const orta = { x: wr.width / 2 - r.width / 2, y: wr.height / 2 - r.height / 2 };
        const bUz = birinci ? 2.1 : 1.7;
        flier.style.transform = `translate(${bx}px, ${by}px)`;
        baslikEl.textContent = `${t('s_fav_sira', { n: k + 1 })} · ${f.title} · ${t('s_fav_puan', { rating: puan(f.rating) })}`;
        void o.oyna(baslikEl, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 260, fill: 'both' });
        // büyüyerek ızgaradan çıkar...
        if (!(await o.oyna(flier, [{ transform: `translate(${bx}px, ${by}px) scale(1)` }, { transform: `translate(${orta.x}px, ${orta.y}px) scale(${bUz})` }], { duration: birinci ? 380 : 260, easing: EASE_YAY, fill: 'both' }))) return;
        // ...ve kürsüdeki yerine uçar
        const sx = sr.width / r.width;
        const sy = sr.height / r.height;
        const hx = sr.left - wr.left;
        const hy = sr.top - wr.top;
        if (!(await o.oyna(flier, [{ transform: `translate(${orta.x}px, ${orta.y}px) scale(${bUz})` }, { transform: `translate(${hx}px, ${hy}px) scale(${sx}, ${sy})` }], { duration: birinci ? 520 : 380, easing: EASE_CIKIS, fill: 'both' }))) return;
        slot.style.visibility = '';
        flier.remove();
      }
      // örtü kalkar, sıralı liste gelir
      await o.oyna(katman, [{ opacity: 1 }, { opacity: 0 }], { duration: 380, fill: 'both' });
      katman.remove();
      baslikEl.textContent = '';
      listeEl.style.visibility = '';
      o.girisSirali(satirlar, 0);
    },
  };
}
