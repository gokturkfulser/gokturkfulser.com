// Süre ("sayaç": odometer + 7 gün dairesi + 35 mm çizgisi) ve Takvim ("hızlandırılmış yıl") slaytları.
import { gunAy, ondalik, utc } from './bicim.ts';
import { s, h } from './dom.ts';
import { EASE_CIKIS, EASE_YAY, filmKm, gunDaireleri, haneler, yilGunu } from './hareket.ts';
import { hucreMerkezi, isiHaritasi, srTablo } from './grafik.ts';
import { sayi, t, tn } from './metinler.ts';
import { seriVurgusu } from './tema.ts';
import { ara, degisken, baslik, dev, dipnot, ic, metin, slaytKok, srMetin, varsayilanGiris, type Baglam, type Slayt } from './slayt.ts';
import { ayAdi } from './bicim.ts';
import { ayToplamlari } from './grafik.ts';
import { sonra } from './slayt.ts';

const DAIRE_ENCOK = 7;

// ---------- 3. süre ----------
export function sureSlayt(b: Baglam): Slayt | null {
  const { st } = b;
  const m = st.toplam_sure;
  if (!m || m.minutes <= 0) return null;
  const saat = m.minutes / 60;
  const tamSaat = m.hours;
  const hane = haneler(tamSaat);

  // odometer: her hane 0–9 + 0–9 (20 satır) sütunu; doğal hâl son rakamda
  const sutunlar = hane.map((d) => {
    const dizi = h('span', { class: 'odo-dizi' }, ...Array.from({ length: 20 }, (_, i) => h('span', { class: 'odo-r' }, String(i % 10))));
    dizi.style.transform = `translateY(${-(10 + d) * 5}%)`;
    return { d, dizi, kutu: h('span', { class: 'odo-k' }, dizi) };
  });
  const sayiEl = h('p', { class: `t-dev ${hane.length <= 3 ? 'dev-3' : hane.length === 4 ? 'dev-4' : 'dev-5'} odo`, 'aria-label': sayi(tamSaat) }, ...sutunlar.map((x) => x.kutu));
  sayiEl.setAttribute('data-g', '');

  const { oranlar, kalanGun } = gunDaireleri(saat, DAIRE_ENCOK);
  const daireler = oranlar.map((oran) => {
    const iz = s('circle', { class: 'daire-iz', cx: 50, cy: 50, r: 42, pathLength: 100 });
    const dolgu = s('circle', {
      class: 'daire-dolgu',
      cx: 50,
      cy: 50,
      r: 42,
      pathLength: 100,
      'stroke-dasharray': '100 100',
      'stroke-dashoffset': 100 * (1 - oran),
      transform: 'rotate(-90 50 50)',
    });
    return { oran, dolgu, svg: s('svg', { class: 'daire', viewBox: '0 0 100 100', 'aria-hidden': 'true', focusable: 'false' }, iz, dolgu) };
  });
  const daireSatiri = h(
    'div',
    { class: 'daireler', role: 'img', 'aria-label': t('s_sure_daire_etiket', { hours: sayi(tamSaat) }) },
    ...daireler.map((d) => d.svg),
    kalanGun > 0 ? h('span', { class: 't-metin daire-artan', 'aria-hidden': 'true' }, `+${kalanGun}`) : null,
  );
  daireSatiri.setAttribute('data-g', '');

  const km = filmKm(m.minutes);
  const kmCizgi = h('div', { class: 'km-cizgi', 'aria-hidden': 'true' });
  const kmSatiri = h('div', { class: 'km' }, metin(t('s_sure_film', { km: sayi(Math.round(km)) }), 'km-metin'), kmCizgi);

  const el = slaytKok(
    'sure',
    ic(
      ara(t('s_sure_ara')),
      sayiEl,
      baslik(t('s_sure_sonra')),
      daireSatiri,
      metin(t('s_sure_gun'), 'soluk'),
      kmSatiri,
      srMetin(t('sure_aciklama', { minutes: sayi(m.minutes) })),
      srTablo(
        t('sure_baslik'),
        ['', 'min'],
        [
          [t('sure_baslik'), m.minutes],
          ...m.comparisons.map((c) => [c.key, c.minutes]),
        ],
      ),
    ),
    dipnot(t('sure_dipnot', { counted: sayi(m.counted), excluded: sayi(m.excluded['no_runtime'] ?? 0) }), t('s_sure_film', { km: ondalik(km, 1) })),
  );

  return {
    anahtar: 'sure',
    el,
    tema: b.tema,
    oynat: async (o) => {
      const sade = o.sade;
      // 1) ara satır ve alt başlık hemen gelir; sayı dönerken diğerleri sırayla
      o.girisSirali(el.querySelectorAll('[data-g]:not(.odo)'), 150);
      // 2) odometer: sağdaki hane en çok döner, soldaki önce durur gibi (süreler artar)
      sutunlar.forEach((x, i) => {
        void o.oyna(
          x.dizi,
          [{ transform: 'translateY(0%)' }, { transform: `translateY(${-(10 + x.d) * 5}%)` }],
          { duration: (sade ? 1500 : 2000) + i * 350, easing: 'cubic-bezier(0.12, 0.75, 0.2, 1)', fill: 'both' },
        );
      });
      // 3) 7 daire saat yönünde sırayla dolar; kısmi son daire hafif esneyerek durur
      daireler.forEach((d, i) => {
        const son = i === daireler.length - 1 && d.oran < 1;
        const hedef = 100 * (1 - d.oran);
        void o.oyna(d.dolgu, [{ strokeDashoffset: 100 }, { strokeDashoffset: hedef }], {
          duration: son ? 900 : 600,
          delay: 500 + i * 240,
          easing: son ? EASE_YAY : EASE_CIKIS,
          fill: 'both',
        });
      });
      // 4) en son 35 mm çizgisi soldan sağa uzar
      const kmBasla = 500 + daireler.length * 240 + 700;
      void o.oyna(kmCizgi, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 900, delay: kmBasla, easing: EASE_CIKIS });
      void o.oyna(kmSatiri.querySelector('.km-metin'), [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 600, delay: kmBasla - 100 });
    },
  };
}

// ---------- 4. takvim ----------
export function takvimSlayt(b: Baglam): Slayt | null {
  const { st } = b;
  const m = st.heatmap;
  if (!m) return null;
  const seri = st.en_uzun_seri;
  const g = m.busiest_day;
  const aylar = ayToplamlari(m.year, m.counts);
  const isi = isiHaritasi(m.year, m.counts, t('heatmap_etiket'));
  isi.setAttribute('data-g', '');

  // en uzun seri: serideki günlerin hücreleri vurgu renginde ve hafif büyük (ay atlasa her ayda ayrı vurgulanır)
  const ocak1 = Date.UTC(m.year, 0, 1);
  const hucreler: SVGElement[] = [];
  if (seri && seri.days >= 2) {
    const bas = Math.round((utc(seri.start).getTime() - ocak1) / 86400000);
    const bit = Math.round((utc(seri.end).getTime() - ocak1) / 86400000);
    for (let i = bas; i <= bit; i++) {
      const c = hucreMerkezi(m.year, i);
      const w = 7.6;
      const hh = 6.3;
      hucreler.push(s('rect', { class: 'seri-hucre', x: (c.x - w / 2).toFixed(2), y: (c.y - hh / 2).toFixed(2), width: w, height: hh, rx: 1, 'data-gun': i }));
    }
    for (const c of hucreler) isi.append(c);
    degisken(isi, '--seri', seriVurgusu(b.tema, b.palet));
  }

  const tarih = h('p', { class: 't-metin takvim-tarih', 'aria-hidden': 'true' }, '');
  const el = slaytKok(
    'takvim',
    ic(
      ara(t('s_takvim_ara')),
      dev(String(m.active_days)),
      sonra(t('s_takvim_sonra')),
      h('div', { class: 'takvim-kap' }, isi, tarih),
      seri ? metin(t('heatmap_seri', { days: sayi(seri.days), start: gunAy(seri.start), end: gunAy(seri.end) })) : null,
      srTablo(
        t('heatmap_etiket'),
        [t('heatmap_tablo_ay'), t('heatmap_tablo_film'), t('heatmap_tablo_gun')],
        aylar.map((a) => [ayAdi(a.ay), a.film, a.gun]),
      ),
    ),
    dipnot(g.short_count > 0 ? t('heatmap_en_cok_kisa', { date: gunAy(g.date), n: g.count, short: g.short_count }) : t('heatmap_en_cok', { date: gunAy(g.date), n: g.count }), t('heatmap_lejant')),
  );
  const gunSayisi = m.counts.length;

  return {
    anahtar: 'takvim',
    el,
    tema: b.tema,
    oynat: async (o) => {
      const aktifler = [...isi.querySelectorAll<SVGElement>('.ha2, .ha3, .ha4')];
      const SURE = o.sade ? 1100 : 1500;
      o.girisSirali(el.querySelectorAll('[data-g]:not(.takvim-kap)'), 100);
      void o.oyna(isi, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
      // günler sırayla dolar (sade: aylara toplu)
      if (o.sade) {
        isi.querySelectorAll('.ay').forEach((ay, i) => {
          void o.oyna(ay.querySelector('.aktif'), [{ opacity: 0 }, { opacity: 1 }], { duration: SURE / 12, delay: 200 + (i * SURE) / 12, easing: 'linear' });
        });
      } else {
        for (const a of aktifler) {
          const idx = Number(a.getAttribute('data-gun'));
          void o.oyna(a, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: 250 + (idx / gunSayisi) * SURE, easing: 'linear' });
        }
      }
      // köşede tarih sayacı
      void o.oyna(tarih, [{ visibility: 'visible', opacity: 1 }, { visibility: 'visible', opacity: 1 }], { duration: 250 + SURE + 200 });
      void o
        .ilerleme(
          SURE,
          (p) => {
            tarih.textContent = gunAy(yilGunu(m.year, Math.min(gunSayisi - 1, Math.round(p * (gunSayisi - 1)))));
          },
          (p) => p,
        )
        .then(() => undefined);
      // bitince en uzun serinin hücreleri sırayla vurgulanır
      hucreler.forEach((c, i) => void o.oyna(c, [{ opacity: 0, transform: 'scale(0.2)' }, { opacity: 1, transform: 'scale(1.3)' }], { duration: 320, delay: 250 + SURE + 100 + Math.min(i, 40) * 25, easing: EASE_YAY, fill: 'backwards' }));
    },
    sifirla: () => {
      tarih.textContent = '';
    },
  };
}

export { varsayilanGiris };
