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
const UST_PAY = 64; // av ızgarasının üst boşluğu (ilerleme çubukları ve düğmeler için)

// Avın tempo sabitleri (ms). Toplam yaklaşık 12 sn: 4 x ~2,1 sn + 1. sıra ~2,9 sn + açılış/kapanış.
const TEMPO = {
  yanlis: 2, // her favori için yanlış posterde duraklama sayısı
  yanlisBir: 3, // 1. sıra için (daha çok gerilim)
  yanlisGit: 130,
  yanlisDur: 100,
  inis: 240,
  inisBir: 320,
  buyu: 500,
  buyuBir: 600,
  bekle: 100,
  bekleBir: 220,
  uc: 600,
  ucBir: 700,
  devir: 240,
} as const;

/** Görselleri önceden yükler ve çözer (en çok 2,5 sn); uçan kopya ilk karede boş görünmesin. Yüklenemeyen de döner. */
async function resimleriHazirla(urller: string[]): Promise<HTMLImageElement[]> {
  const resimler = urller.map((u) => {
    const img = h('img', { src: u, alt: '', width: 185, height: 278, decoding: 'async', crossorigin: 'anonymous' });
    return img;
  });
  const bekle = Promise.all(resimler.map((img) => img.decode().catch(() => undefined)));
  await Promise.race([bekle, new Promise((coz) => setTimeout(coz, 2500))]);
  return resimler;
}

export function favorilerSlayt(b: Baglam): Slayt | null {
  const { st } = b;
  const liste = st.favoriler?.films;
  if (!liste || liste.length < 3) return null;
  const favs: Favori[] = liste.slice(0, 5);

  const slotlar = favs.map((f, i) => {
    const rozet = h('span', { class: 'fav-rozet', 'aria-hidden': 'true' }, String(i + 1));
    return h('figure', { class: `fav-slot ${i === 0 ? 'fav-bir' : 'fav-kucuk'}` }, posterKutu(f, i === 0 ? 'w185' : 'w92', 'fav-p', false, { eager: true }), rozet);
  });
  const kucukler = h('div', { class: 'fav-kucukler' }, ...slotlar.slice(1));
  const podyum = h('div', { class: 'fav-podyum' }, slotlar[0], kucukler);
  const sahne = h('div', { class: 'fav-sahne' }, podyum);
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
      // av, kürsüyle sınırlı kalmaz: tüm slaytı kaplar (daha çok poster, daha büyük sahne)
      const wr = el.getBoundingClientRect();
      if (yedekler.length < 8 || wr.width < 120 || wr.height < 300) {
        varsayilanGiris(el)(o);
        return;
      }
      const sade = o.sade;
      const hazirResim = await o.disIs(resimleriHazirla(favs.map((f) => posterUrl(f.poster_id!, 'w185'))));
      await o.disIs(resimleriHazirla(favs.map((f, i) => posterUrl(f.poster_id!, i === 0 ? 'w185' : 'w92'))));
      if (o.bitti) return;
      const rast = tohumluRastgele(st.year * 17 + favs.length);
      // ızgara: sahne alanını dolduran KOLON sütun, posterler 2:3
      const hucreW = (wr.width - (KOLON - 1) * 4) / KOLON;
      const hucreH = hucreW * 1.5;
      const satir = Math.max(2, Math.floor((wr.height - UST_PAY + 4) / (hucreH + 4)));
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
      const izgara = h('div', { class: 'fav-izgara' });
      izgara.style.setProperty('--kol', String(KOLON));
      katman.append(izgara);
      const yakala = h('p', { class: 'fav-yakala t-baslik' }, '');
      const hucreEl = hucreler.map(({ f }, i) => {
        const hc = h('div', { class: 'fav-hucre' });
        if (i < ucuncu || hucreler[i].fav >= 0) {
          const img = h('img', { src: posterUrl(f.poster_id!, 'w92'), alt: '', width: 92, height: 138, loading: 'eager', decoding: 'async', crossorigin: 'anonymous' });
          img.addEventListener('error', () => img.remove(), { once: true });
          hc.append(img);
        }
        izgara.append(hc);
        return hc;
      });
      const spotD = hucreW * 2.6;
      const spot = h('div', { class: 'fav-spot' });
      spot.style.width = `${spotD}px`;
      spot.style.height = `${spotD}px`;
      katman.append(spot, yakala);
      el.append(katman);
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

      // 5 → 1 (liste sırası tersine). Her favori: spot 2–3 yanlış posterde (gerilim) duraklar, doğruya iner; poster
      // dönerek ve gölgeyle büyür, kısa bekler, kürsüye uçar. Uçan kopya kürsüde KALIR; av örtüsü kürsüyü kapattığı
      // için eskiden yuvaya inen poster örtünün altında kalıp kayboluyordu (hatanın kök nedeni).
      const T = TEMPO;
      o.son(() => kucukler.classList.remove('karart'));
      const kullanilan = new Set<number>(yuvaIdx);
      for (let k = favs.length - 1; k >= 0; k--) {
        const f = favs[k];
        const hedefHucre = yuvaIdx[k];
        const birinci = k === 0;
        // yanlış duraklar: favori olmayan, ızgarada rastgele hücreler (ardışık tekrar yok)
        const yanlis: number[] = [];
        for (let n = 0; n < (birinci ? T.yanlisBir : T.yanlis); n++) {
          let c = Math.floor(rast() * toplam);
          for (let d = 0; d < toplam && (kullanilan.has(c) || yanlis.includes(c)); d++) c = (c + 1) % toplam;
          yanlis.push(c);
        }
        for (const c of yanlis) {
          if (!(await git(merkez(c), T.yanlisGit))) return;
          if (!(await o.bekle(T.yanlisDur))) return;
        }
        if (!(await git(merkez(hedefHucre), birinci ? T.inisBir : T.inis))) return;

        const r = hucreEl[hedefHucre].getBoundingClientRect();
        const slot = slotlar[k];
        const sr = slot.getBoundingClientRect();
        const bm = { x: r.left - wr.left + r.width / 2, y: r.top - wr.top + r.height / 2 };
        const hm = { x: sr.left - wr.left + sr.width / 2, y: sr.top - wr.top + sr.height / 2 };
        const orta = { x: wr.width / 2, y: wr.height / 2 };
        const bUz = ((birinci ? 0.68 : 0.5) * wr.width) / r.width;
        const kucul = sr.width / r.width;
        const konumla = (m: { x: number; y: number }, olcek: number, aci = 0): string => `translate(${m.x - r.width / 2}px, ${m.y - r.height / 2}px) scale(${olcek}) rotate(${aci}deg)`;

        const flier = h('div', { class: 'fav-ucan' }, hazirResim[k]);
        flier.style.width = `${r.width}px`;
        flier.style.height = `${r.height}px`;
        flier.style.transform = konumla(bm, 1);
        katman.append(flier);
        o.son(() => flier.remove());
        // ızgara hücresi, uçan kopya tam üstüne oturduktan SONRA gizlenir (aynı karede; boşluk oluşmaz)
        hucreEl[hedefHucre].style.visibility = 'hidden';
        yakala.textContent = `${t('s_fav_sira', { n: k + 1 })} · ${f.title} · ${t('s_fav_puan', { rating: puan(f.rating) })}`;
        void o.oyna(yakala, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 260, fill: 'both' });
        if (birinci) kucukler.classList.add('karart');
        // büyür: hafif dönerek, gölgeyle...
        const aci = birinci ? -3 : k % 2 === 0 ? -4 : 4;
        flier.style.transform = konumla(orta, bUz, aci);
        if (!(await o.oyna(flier, [{ transform: konumla(bm, 1) }, { transform: konumla(orta, bUz, aci) }], { duration: birinci ? T.buyuBir : T.buyu, easing: EASE_YAY, fill: 'both' }))) return;
        // ...kısa bekler (poster okunur)...
        if (!(await o.bekle(birinci ? T.bekleBir : T.bekle))) return;
        // ...ve kürsüdeki yerine yumuşak iner
        flier.style.transform = konumla(hm, kucul);
        if (!(await o.oyna(flier, [{ transform: konumla(orta, bUz, aci) }, { transform: konumla(hm, kucul) }], { duration: birinci ? T.ucBir : T.uc, easing: EASE_CIKIS, fill: 'both' }))) return;
        // iniş tamam: uçan kopya kürsü konumunda KALIR (av örtüsü kürsüyü kapattığı için yuva görünmez); devir, av
        // bitince örtü solarken olur
      }
      kucukler.classList.remove('karart');
      // devir: kürsüdeki gerçek yuvalar görünür olur, uçan kopyalarla örtü birlikte solar (poster hiç kaybolmaz)
      slotlar.forEach((sl) => (sl.style.visibility = ''));
      await o.oyna(katman, [{ opacity: 1 }, { opacity: 0 }], { duration: T.devir * 2, fill: 'both' });
      katman.remove();
      yakala.textContent = '';
      listeEl.style.visibility = '';
      o.girisSirali(satirlar, 0);
    },
  };
}
