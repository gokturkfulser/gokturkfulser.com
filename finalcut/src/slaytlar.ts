// Story slaytları: her biri Stats'tan bir DOM kökü üretir; veri yetersizse null (slayt atlanır).
// Her slaytta tek mesaj + tek görsel; görselin tablo karşılığı .sr-only. Metin yalnızca metinler.ts'ten.
// Açıklama / "hesaba katılmayan" notları bir "i" düğmesinin arkasındadır (varsayılan gizli).
import { posterUrl, type FarkFilm, type FilmOdulu, type FilmRef, type Kisi, type Stats } from './api.ts';
import { ayAdi, dilAdi, gunAy, gunAyYil, gunKisa, ondalik, puan, sureHm, ulkeAdi, utc } from './bicim.ts';
import { ayToplamlari, endeks, isiHaritasi, olcek, srTablo, sutunlar, yatayCubuklar } from './grafik.ts';
import { agGrafigi } from './ag.ts';
import { atifBlogu, markaYazisi } from './atif.ts';
import { izgaraHesapla } from './mozaik-hesap.ts';
import { dunyaHaritasi } from './harita.ts';
import { posterKutu } from './poster.ts';
import { h } from './dom.ts';
import { ana } from './yollar.ts';
import { paylasBlogu } from './paylas.ts';
import { filmAdi, odulSatirlari, ozetSayilari, yuzde } from './ozet-veri.ts';
import { LOCALE, buyuk, karsilastirmaAdi, sayi, t, tn, turAdi } from './metinler.ts';

type Slayt = (st: Stats) => HTMLElement | null;

let bilgiNo = 0;

/** "i" düğmesi + açılır panel (button + aria-expanded; açıkken slayt üzerinde). */
function dipnot(...metinler: string[]): HTMLElement {
  const id = `bilgi-${++bilgiNo}`;
  const panel = h(
    'div',
    { class: 'bilgi-panel', id, role: 'note', hidden: '' },
    ...metinler.map((m) => h('p', null, m)),
  );
  const dugme = h(
    'button',
    { type: 'button', class: 'bilgi-dugme', 'aria-expanded': 'false', 'aria-controls': id, 'aria-label': t('bilgi_etiket') },
    'i',
  );
  dugme.addEventListener('click', () => {
    const acik = dugme.getAttribute('aria-expanded') === 'true';
    dugme.setAttribute('aria-expanded', String(!acik));
    dugme.setAttribute('aria-label', acik ? t('bilgi_etiket') : t('bilgi_kapat'));
    panel.hidden = acik;
  });
  return h('div', { class: 'bilgi' }, panel, dugme);
}

const kicker = (metin: string): HTMLElement => h('p', { class: 'kicker' }, buyuk(metin));
const film = filmAdi;
const kucuk = (m: string): string => m.toLocaleLowerCase(LOCALE);
const ilkHarf = (m: number): string => buyuk(ayAdi(m)).slice(0, 1);

/** Solda küçük poster (dekoratif: başlık yanında yazılı), sağda içerik. */
function posterli(f: FilmRef, sinif: string, ...icerik: (HTMLElement | null)[]): HTMLElement {
  return h('div', { class: `${sinif} posterli` }, posterKutu(f, 'w92', 'poster-kucuk'), h('div', { class: 'posterli-icerik' }, ...icerik));
}

function gunEkle(iso: string, n: number): string {
  return new Date(utc(iso).getTime() + n * 86400000).toISOString().slice(0, 10);
}

// ---------- kapak: arka plan mozaiğin karartılmış, bulanık hâli (CSS filter); poster yoksa palet gradyanı ----------
const KAPAK_POSTER = 60;

const kapak: Slayt = (st) => {
  const kok = h(
    'div',
    { class: 'ic kapak' },
    markaYazisi(),
    kicker(t('kapak_ust', { year: st.year })),
    h('h2', { class: 'dev' }, st.username || t('kapak_zip_adi')),
    h('p', { class: 'sayi' }, tn('kapak_film', st.unique_films)),
    h('p', { class: 'metin' }, t('kapak_kayit', { n: sayi(st.entries) })),
  );
  const afisler = (st.poster_mozaik?.films ?? []).filter((f) => f.poster_id).slice(0, KAPAK_POSTER);
  if (afisler.length >= 12) {
    // Renge göre sıralı mozaik: bulanıklaşınca renk akışı görünür. Yüklenemeyen görsel kaldırılır.
    const fon = h('div', { class: 'kapak-fon', 'aria-hidden': 'true' });
    for (const f of afisler) {
      const img = h('img', { src: posterUrl(f.poster_id!, 'w92'), alt: '', width: 92, height: 138, loading: 'eager', decoding: 'async' });
      img.addEventListener('error', () => img.remove(), { once: true });
      fon.append(img);
    }
    kok.prepend(fon);
    kok.classList.add('fonlu');
  }
  const renkler = (st.yilin_paleti?.colors ?? []).slice(0, 3).map((c) => c.hex);
  if (renkler.length > 0) {
    kok.classList.add('renkli');
    for (let i = 0; i < 3; i++) kok.style.setProperty(`--g${i + 1}`, renkler[Math.min(i, renkler.length - 1)]);
  }
  return kok;
};

// ---------- poster mozaiği + yılın renkleri ----------
// Yalnızca posteri olan filmler girer (posterisiz sayısı altta tek satır). Görseller eager (küçük w92,
// kendi servisimiz); yüklenemeyen poster mozaikten düşer ve ızgara yeniden hesaplanır. Izgara
// hücre sayısı/boyutu ölçülen alana göre `izgaraHesapla` ile seçilir (posterler 2:3).
const mozaik: Slayt = (st) => {
  const m = st.poster_mozaik;
  if (!m) return null;
  const p = st.yilin_paleti;
  const posterli = m.films.filter((f) => f.poster_id);
  const izgara = h('div', { class: 'mozaik', role: 'group', 'aria-label': t('mozaik_etiket') });
  const alan = h('div', { class: 'mozaik-alan' }, izgara);
  const not = h('p', { class: 'metin soluk mozaik-not' });
  let dusen = 0;
  const hucreler: HTMLElement[] = [];
  const notuYaz = (): void => {
    const n = m.films.length - posterli.length + dusen;
    not.textContent = n > 0 ? tn('mozaik_posterisiz', n) : '';
    not.hidden = n === 0;
  };
  const yerlestir = (): void => {
    const g = izgaraHesapla(hucreler.length, alan.clientWidth, alan.clientHeight);
    if (g.hucre <= 0) return;
    izgara.style.setProperty('--kol', String(g.kol));
    izgara.style.setProperty('--w', `${g.hucre.toFixed(2)}px`);
  };
  for (const f of posterli) {
    const el = posterKutu(f, 'w92', 'mozaik-p', true, {
      eager: true,
      hata: () => {
        el.remove();
        hucreler.splice(hucreler.indexOf(el), 1);
        dusen += 1;
        notuYaz();
        yerlestir();
      },
    });
    hucreler.push(el);
    izgara.append(el);
  }
  notuYaz();
  new ResizeObserver(yerlestir).observe(alan);
  const renkSw = (hex: string): HTMLElement => {
    const sw = h('span', { class: 'palet-sw', 'aria-hidden': 'true' });
    sw.style.setProperty('--c', hex);
    return sw;
  };
  const serit = p ? h('div', { class: 'palet-serit', role: 'img', 'aria-label': t('palet_etiket') }, ...p.colors.map((c) => renkSw(c.hex))) : null;
  return h(
    'div',
    { class: 'ic mozaik-slayt' },
    kicker(t('mozaik_baslik')),
    alan,
    not,
    p
      ? h(
          'div',
          { class: 'palet' },
          h('h2', { class: 'palet-baslik' }, t('palet_baslik')),
          serit,
          h(
            'ul',
            { class: 'palet-liste' },
            ...p.colors.map((c) => {
              const ornek = t('palet_ornek', { film: film(c.example) });
              return h('li', null, renkSw(c.hex), h('code', null, c.hex), h('span', { class: 'palet-ornek', title: ornek }, ornek), h('span', { class: 'palet-oy' }, tn('palet_oy', c.films)));
            }),
          ),
        )
      : null,
    p
      ? srTablo(t('palet_baslik'), [t('palet_tablo_renk'), t('palet_tablo_film'), t('palet_tablo_ornek')], p.colors.map((c) => [c.hex, c.films, film(c.example)]))
      : null,
    dipnot(
      t('mozaik_dipnot', {
        none: sayi(m.films.length - posterli.length),
        voters: sayi(p?.voters ?? 0),
        gray: sayi(p?.gray_films ?? 0),
        nocolor: sayi(p?.without_color ?? 0),
      }),
    ),
  );
};

// ---------- toplam süre ----------
const toplamSure: Slayt = (st) => {
  const m = st.toplam_sure;
  if (!m) return null;
  const parcalar: string[] = [];
  if (m.days_part > 0) parcalar.push(tn('sure_gun', m.days_part));
  if (m.hours_part > 0 || m.days_part === 0) parcalar.push(tn('sure_saat', m.hours_part));
  if (m.days_part === 0 && m.minutes_part > 0) parcalar.push(tn('sure_dakika', m.minutes_part));
  const sec = m.comparisons.find((c) => c.key === m.featured);
  const cubuk = [{ metin: sureHm(m.minutes), deger: m.minutes, vurgu: true }];
  if (sec) cubuk.push({ metin: sureHm(sec.minutes), deger: sec.minutes, vurgu: false });
  return h(
    'div',
    { class: 'ic' },
    kicker(t('sure_baslik')),
    h('p', { class: 'sayi' }, parcalar.join(' ')),
    h('p', { class: 'metin' }, t('sure_aciklama', { minutes: sayi(m.minutes) })),
    sec ? h('p', { class: 'metin' }, t('sure_karsilastirma', { ratio: ondalik(sec.ratio, 1), name: karsilastirmaAdi(sec.key) })) : null,
    sec ? yatayCubuklar(cubuk, t('grafik_sure_etiket')) : null,
    srTablo(
      t('grafik_sure_etiket'),
      ['', 'min', '×'],
      [
        [t('sure_baslik'), m.minutes, ''],
        ...m.comparisons.map((c) => [karsilastirmaAdi(c.key), c.minutes, ondalik(c.ratio, 1)]),
      ],
    ),
    dipnot(t('sure_dipnot', { counted: sayi(m.counted), excluded: sayi(m.excluded['no_runtime'] ?? 0) })),
  );
};

// ---------- heatmap + seri ----------
function lejant(metin: string, siniflar: string[]): HTMLElement {
  return h(
    'p',
    { class: 'lejant' },
    h('span', { class: 'lejant-sw', 'aria-hidden': 'true' }, ...siniflar.map((c) => h('span', { class: `sw ${c}` }))),
    metin,
  );
}

const heatmap: Slayt = (st) => {
  const m = st.heatmap;
  if (!m) return null;
  const seri = st.en_uzun_seri;
  const g = m.busiest_day;
  const aylar = ayToplamlari(m.year, m.counts);
  return h(
    'div',
    { class: 'ic' },
    h('h2', { class: 'baslik' }, tn('heatmap_baslik', m.active_days)),
    isiHaritasi(m.year, m.counts, t('heatmap_etiket')),
    lejant(t('heatmap_lejant'), ['sw0', 'sw1', 'sw2', 'sw3']),
    seri
      ? h('p', { class: 'metin' }, t('heatmap_seri', { days: sayi(seri.days), start: gunAy(seri.start), end: gunAy(seri.end) }))
      : null,
    h(
      'p',
      { class: 'metin' },
      g.short_count > 0
        ? t('heatmap_en_cok_kisa', { date: gunAy(g.date), n: g.count, short: g.short_count })
        : t('heatmap_en_cok', { date: gunAy(g.date), n: g.count }),
    ),
    srTablo(
      t('heatmap_etiket'),
      [t('heatmap_tablo_ay'), t('heatmap_tablo_film'), t('heatmap_tablo_gun')],
      aylar.map((a) => [ayAdi(a.ay), a.film, a.gun]),
    ),
  );
};

// ---------- en yoğun hafta ----------
const hafta: Slayt = (st) => {
  const w = st.en_yogun_hafta;
  if (!w) return null;
  const gunler: string[] = [];
  for (let g = w.start; g <= w.end; g = gunEkle(g, 1)) gunler.push(g);
  const veri = gunler.map((g) => {
    const f = w.films.filter((x) => x.watched_date === g);
    const uzun = f.filter((x) => x.duration === 'long').length;
    return { etiket: buyuk(gunKisa(g)), deger: uzun, diger: f.length - uzun };
  });
  const digerVar = veri.some((d) => d.diger > 0);
  return h(
    'div',
    { class: 'ic' },
    h('h2', { class: 'baslik' }, t('hafta_baslik')),
    h('p', { class: 'metin' }, tn('hafta_ozet', w.long_count, { start: gunAy(w.start), end: gunAy(w.end) })),
    w.short_count > 0 ? h('p', { class: 'metin soluk' }, tn('hafta_kisa', w.short_count)) : null,
    sutunlar(veri, t('hafta_gunler_etiket')),
    digerVar ? lejant(t('hafta_lejant'), ['sw4', 'sw-diger']) : null,
    srTablo(
      t('hafta_gunler_etiket'),
      [t('hafta_tablo_gun'), t('hafta_tablo_film')],
      w.films.map((f) => [gunAy(f.watched_date), film(f)]),
    ),
    dipnot(t('hafta_dipnot', { year: st.year })),
  );
};

// ---------- maraton günleri ----------
const maraton: Slayt = (st) => {
  const m = st.maraton_gunleri;
  if (!m) return null;
  const top = m.top;
  const gorunen = top.films.slice(0, 8);
  return h(
    'div',
    { class: 'ic' },
    h('h2', { class: 'baslik' }, t('maraton_baslik')),
    h('p', { class: 'metin vurgu' }, t('maraton_ozet', { date: gunAy(top.date), count: top.count, sure: sureHm(top.runtime_minutes) })),
    h('p', { class: 'kart-etiket' }, t('maraton_filmler')),
    h('div', { class: 'poster-seridi' }, ...gorunen.map((f) => posterKutu(f, 'w92', 'poster-kucuk'))),
    h(
      'ol',
      { class: 'film-listesi' },
      ...gorunen.map((f) => h('li', null, film(f))),
      top.films.length > gorunen.length ? h('li', { class: 'soluk' }, t('maraton_diger', { n: top.films.length - gorunen.length })) : null,
    ),
    h('p', { class: 'metin' }, tn('maraton_gun', m.days.length)),
    dipnot(t('maraton_dipnot', { n: m.excluded['no_runtime'] ?? 0 })),
  );
};

// ---------- mevsimsellik ----------
const mevsim: Slayt = (st) => {
  const m = st.mevsimsellik;
  const b = m?.findings[0];
  if (!m || !b) return null;
  const tur = turAdi(b.genre);
  const ikinci = m.findings[1];
  const grafikBaslik = t('mevsim_grafik', { genre: tur });
  const vurgu = t('mevsim_vurgu', { month: ayAdi(b.month), count: b.count });
  return h(
    'div',
    { class: 'ic' },
    h('h2', { class: 'baslik' }, t('mevsim_baslik', { genre: tur })),
    h('p', { class: 'metin' }, t('mevsim_ozet', { month: ayAdi(b.month), count: b.count, genre: kucuk(tur), lift: ondalik(b.lift, 1) })),
    ikinci ? h('p', { class: 'metin soluk' }, t('mevsim_ikinci', { genre: kucuk(turAdi(ikinci.genre)), month: ayAdi(ikinci.month), lift: ondalik(ikinci.lift, 1) })) : null,
    h('p', { class: 'grafik-baslik' }, grafikBaslik),
    sutunlar(
      m.months.map((a) => ({ etiket: ilkHarf(a.month), deger: a.genres[b.genre] ?? 0, vurgu: a.month === b.month })),
      `${grafikBaslik}. ${vurgu}`,
    ),
    h('p', { class: 'metin vurgu' }, vurgu),
    srTablo(
      grafikBaslik,
      [t('mevsim_tablo_ay'), t('mevsim_tablo_film')],
      m.months.map((a) => [a.month === b.month ? `${ayAdi(a.month)} *` : ayAdi(a.month), a.genres[b.genre] ?? 0]),
    ),
    dipnot(t('mevsim_dipnot', { counted: sayi(m.counted), excluded: sayi(m.excluded['no_genres'] ?? 0) })),
  );
};

// ---------- sinema yaşı: çerçeveye göre ----------
const sinemaYasi: Slayt = (st) => {
  const m = st.sinema_yasi;
  if (!m) return null;
  const sutun = m.decades.map((d, i, a) => ({
    etiket: a.length > 8 && i % 2 === 1 ? '' : String(d.decade),
    deger: d.count,
  }));
  const yasMetni = tn('yas_yil', Math.round(m.median_age));
  const metinler =
    m.cerceve === 'guncel'
      ? [
          m.current_year_films > 0 ? h('p', { class: 'metin' }, tn('yas_guncel_bu_yil', m.current_year_films, { year: st.year })) : null,
          h('p', { class: 'metin' }, t('yas_guncel_median', { yil: yasMetni })),
        ]
      : [h('p', { class: 'metin' }, t('yas_hipotetik', { age: Math.round(m.hypothetical_age) }))];
  return h(
    'div',
    { class: 'ic' },
    h('h2', { class: 'baslik' }, m.cerceve === 'guncel' ? t('yas_guncel_baslik', { pct: yuzde(m.recent_share) }) : t('yas_baslik', { yil: yasMetni })),
    ...metinler,
    posterli(m.oldest.film, 'oge', h('p', { class: 'metin soluk' }, t('yas_en_eski', { title: m.oldest.film.title, year: m.oldest.film.year ?? '?' }))),
    m.cerceve === 'yas' ? h('p', { class: 'metin soluk' }, t('yas_en_yeni', { title: m.newest.film.title, year: m.newest.film.year ?? '?' })) : null,
    sutunlar(sutun, t('yas_onyil_etiket')),
    srTablo(
      t('yas_onyil_etiket'),
      [t('yas_tablo_onyil'), t('yas_tablo_film')],
      m.decades.map((d) => [t('yas_onyil', { decade: d.decade }), d.count]),
    ),
    dipnot(t('yas_dipnot', { counted: sayi(m.counted), excluded: sayi(m.excluded['no_release_date'] ?? 0) })),
  );
};

// ---------- kısa filmler ----------
const kisaFilmler: Slayt = (st) => {
  const k = st.kisa_filmler;
  if (!k) return null;
  const seri = k.series;
  return h(
    'div',
    { class: 'ic' },
    kicker(t('kisa_etiket')),
    seri ? h('h2', { class: 'baslik' }, tn('kisa_seri_baslik', seri.count, { name: seri.name })) : h('p', { class: 'sayi' }, tn('kisa_baslik', k.count)),
    seri && k.second_series ? h('p', { class: 'metin vurgu' }, tn('kisa_seri_ikinci', k.second_series.count, { name: k.second_series.name })) : null,
    seri ? (k.count > 0 ? h('p', { class: 'metin' }, tn('kisa_toplam', k.count, { sure: sureHm(k.minutes) })) : null) : h('p', { class: 'metin' }, t('kisa_sure', { sure: sureHm(k.minutes) })),
    k.unknown_episodes > 0 ? h('p', { class: 'metin soluk' }, tn('kisa_bilinmeyen', k.unknown_episodes)) : null,
    dipnot(t('kisa_dipnot', { n: sayi(k.excluded['no_runtime'] ?? 0) })),
  );
};

// ---------- obscurity ----------
const obscurity: Slayt = (st) => {
  const m = st.obscurity;
  if (!m) return null;
  const baslik = m.label === 'mainstream' ? 'obs_baslik_mainstream' : m.label === 'niche' ? 'obs_baslik_niche' : 'obs_baslik_balanced';
  return h(
    'div',
    { class: 'ic' },
    h('h2', { class: 'baslik' }, t(baslik)),
    h('p', { class: 'metin' }, tn('obs_medyan', m.median_votes, { votes: sayi(m.median_votes) })),
    posterli(m.most_obscure, 'oge', h('p', { class: 'metin soluk' }, tn('obs_en_nis', m.most_obscure_votes, { title: film(m.most_obscure), votes: sayi(m.most_obscure_votes) }))),
    olcek(m.median_log10 / 6, t('obs_olcek_alt'), t('obs_olcek_ust'), t('obs_olcek_etiket')),
    srTablo(t('obs_olcek_etiket'), ['TMDB'], [[sayi(m.median_votes)]]),
    dipnot(t('obs_dipnot', { counted: sayi(m.counted), excluded: sayi((m.excluded['no_tmdb'] ?? 0) + (m.excluded['no_votes'] ?? 0)) })),
  );
};

// ---------- hot take ----------
function farkFilmi(etiket: string, f: FarkFilm): HTMLElement {
  return posterli(
    f.film,
    'kart',
    h('p', { class: 'kart-etiket' }, etiket),
    h('p', { class: 'kart-baslik' }, film(f.film)),
    h('p', { class: 'metin soluk' }, t('hot_film_ozet', { rating: puan(f.rating), avg: ondalik(f.vote_average, 1), votes: sayi(f.vote_count) })),
  );
}

const hotTake: Slayt = (st) => {
  const m = st.hot_take;
  if (!m) return null;
  const yon = m.mean_diff > 0.3 ? 'hot_yon_comert' : m.mean_diff < -0.3 ? 'hot_yon_cimri' : 'hot_yon_denge';
  const x = m.excluded;
  const begenmedigin = m.begenmedigin_tur === 'classic' ? 'hot_begenmedigin_classic' : 'hot_begenmedigin_crowd';
  return h(
    'div',
    { class: 'ic' },
    kicker(t('hot_baslik')),
    h('p', { class: 'sayi' }, sayi(Math.round(m.index))),
    h('p', { class: 'metin' }, t('hot_ozet', { diff: ondalik(m.mean_abs_diff, 1) })),
    h('p', { class: 'metin soluk' }, t(yon)),
    endeks(m.index, t('hot_etiket')),
    m.sevdigin_kotu_film ? farkFilmi(t('hot_sevdigin'), m.sevdigin_kotu_film) : null,
    m.begenmedigin_klasik ? farkFilmi(t(begenmedigin), m.begenmedigin_klasik) : null,
    srTablo(t('hot_etiket'), ['index'], [[sayi(m.index)]]),
    dipnot(t('hot_dipnot', { eligible: sayi(m.eligible), unrated: sayi(x['unrated'] ?? 0), no_tmdb: sayi(x['no_tmdb'] ?? 0), low_votes: sayi(x['low_votes'] ?? 0) })),
  );
};

// ---------- ülkeler + diller ----------
function liste(baslik: string, girdiler: [string, number][]): HTMLElement {
  return h(
    'div',
    { class: 'liste' },
    h('h3', null, baslik),
    h('ol', null, ...girdiler.slice(0, 4).map(([ad, n]) => h('li', null, h('span', null, ad), h('span', { class: 'n' }, tn('ulke_film', n))))),
  );
}

const ulkeler: Slayt = (st) => {
  const u = st.ulkeler;
  if (!u) return null;
  const d = st.diller;
  const ulkeListe = Object.entries(u.countries);
  const dilListe = d ? Object.entries(d.languages) : [];
  const [enCok, adet] = ulkeListe[0] ?? ['', 0];
  const topla = (x?: Record<string, number>): number => Object.values(x ?? {}).reduce((a, b) => a + b, 0);
  return h(
    'div',
    { class: 'ic' },
    h('h2', { class: 'baslik' }, d ? t('ulke_baslik', { countries: u.country_count, languages: d.language_count }) : t('ulke_baslik_tek', { countries: u.country_count })),
    h('p', { class: 'metin' }, t('ulke_en_cok', { country: ulkeAdi(enCok), n: adet })),
    dunyaHaritasi(u.countries, t('ulke_harita_etiket')),
    h(
      'div',
      { class: 'listeler' },
      liste(t('ulke_liste'), ulkeListe.map(([k, n]) => [ulkeAdi(k), n])),
      d ? liste(t('dil_liste'), dilListe.map(([k, n]) => [dilAdi(k), n])) : null,
    ),
    srTablo(
      t('ulke_harita_etiket'),
      ['', '#'],
      [...ulkeListe.map(([k, n]) => [ulkeAdi(k), n]), ...dilListe.map(([k, n]) => [dilAdi(k), n])],
    ),
    dipnot(
      t('ulke_dipnot', {
        c: sayi(u.counted),
        cx: sayi(topla(u.excluded)),
        l: sayi(d?.counted ?? 0),
        lx: sayi(topla(d?.excluded)),
      }),
    ),
  );
};

// ---------- yönetmen / oyuncu ----------
function kisiKarti(etiket: string, k: Kisi): HTMLElement {
  return h(
    'div',
    { class: 'kart' },
    h('p', { class: 'kart-etiket' }, etiket),
    h('p', { class: 'kart-baslik' }, k.name),
    h('p', { class: 'metin soluk' }, `${tn('kisi_film', k.films)} · ${k.avg_rating === null ? t('kisi_ort_yok') : t('kisi_ort', { avg: puan(k.avg_rating) })}`),
  );
}

const kisiler: Slayt = (st) => {
  const k = st.kisiler;
  if (!k) return null;
  return h(
    'div',
    { class: 'ic' },
    h('h2', { class: 'baslik' }, t('kisi_baslik')),
    k.yonetmen ? kisiKarti(t('kisi_yonetmen'), k.yonetmen) : null,
    k.oyuncu ? kisiKarti(t('kisi_oyuncu'), k.oyuncu) : null,
    srTablo(
      t('kisi_baslik'),
      ['', 'film'],
      [k.yonetmen, k.oyuncu].filter((x): x is Kisi => !!x).flatMap((x) => x.film_refs.map((f) => [x.name, film(f)])),
    ),
    dipnot(t('kisi_dipnot')),
  );
};

// ---------- yönetmen/oyuncu ağı ----------
const agSlayti: Slayt = (st) => {
  const a = st.ag;
  if (!a) return null;
  const vurgular = new Set<string>([st.kisiler?.yonetmen?.name, st.kisiler?.oyuncu?.name].filter((x): x is string => !!x));
  const sonuc = agGrafigi(a, vurgular, t('ag_etiket'));
  const grafiktekiVurgu = sonuc.nodes.some((n) => vurgular.has(n.id));
  const komsular = new Map<string, string[]>();
  for (const e of sonuc.edges) {
    komsular.set(e.a, [...(komsular.get(e.a) ?? []), e.b]);
    komsular.set(e.b, [...(komsular.get(e.b) ?? []), e.a]);
  }
  const guclu = [...sonuc.edges].sort((x, y) => y.films - x.films || x.a.localeCompare(y.a) || x.b.localeCompare(y.b)).slice(0, 3);
  return h(
    'div',
    { class: 'ic' },
    h('h2', { class: 'baslik' }, t('ag_baslik')),
    h('p', { class: 'metin' }, t('ag_ozet', { people: sonuc.nodes.length, links: sonuc.edges.length })),
    sonuc.svg,
    h(
      'p',
      { class: 'lejant ag-lejant' },
      h('span', { class: 'lejant-oge' }, h('span', { class: 'sw ag-sw-yonetmen', 'aria-hidden': 'true' }), t('ag_lejant_yonetmen')),
      h('span', { class: 'lejant-oge' }, h('span', { class: 'sw ag-sw-oyuncu', 'aria-hidden': 'true' }), t('ag_lejant_oyuncu')),
      grafiktekiVurgu ? h('span', null, t('ag_lejant_vurgu')) : null,
    ),
    sonuc.dropped > 0 ? h('p', { class: 'metin soluk ag-dusen' }, tn('ag_dusen', sonuc.dropped)) : null,
    h('p', { class: 'kart-etiket' }, t('ag_en_guclu')),
    h('ol', { class: 'ag-liste' }, ...guclu.map((e) => h('li', null, tn('ag_baglanti', e.films, { a: e.a, b: e.b })))),
    srTablo(
      t('ag_baslik'),
      [t('ag_tablo_kisi'), t('ag_tablo_rol'), t('ag_tablo_film'), t('ag_tablo_baglanti')],
      sonuc.nodes.map((n) => [n.id, t(n.role === 'director' ? 'ag_rol_director' : 'ag_rol_actor'), n.films, (komsular.get(n.id) ?? []).join(', ')]),
    ),
    dipnot(t('ag_dipnot')),
  );
};

// ---------- ödüller (tek slayt; sunucu bir filme en fazla bir ödül verir) ----------
function filmOdulu(etiket: string, o: FilmOdulu, gerekce: string): HTMLElement {
  const kart = posterli(
    o.film,
    'kart',
    h('p', { class: 'kart-etiket' }, etiket),
    h('p', { class: 'kart-baslik' }, film(o.film)),
    h('p', { class: 'metin soluk' }, gerekce),
  );
  return h('li', { class: 'oduller-oge' }, kart);
}

const oduller: Slayt = (st) => {
  const o = st.oduller;
  const satirlar = odulSatirlari(st);
  if (!o || satirlar.length === 0) return null;
  const kartlar = satirlar.map((a) => filmOdulu(a.etiket, a.odul, a.gerekce));
  const x = o.excluded;
  return h(
    'div',
    { class: 'ic' },
    h('h2', { class: 'baslik' }, t('odul_baslik')),
    h('ul', { class: 'oduller' }, ...kartlar),
    dipnot(t('odul_dipnot', { unrated: sayi(x['unrated'] ?? 0), no_runtime: sayi(x['no_runtime'] ?? 0), no_release_date: sayi(x['no_release_date'] ?? 0), short: sayi(x['short_films'] ?? 0) })),
  );
};

// ---------- kapanış ----------
const kapanis = (kaynakYolu: string): Slayt => (st) => {
  const sayilar = ozetSayilari(st);
  return h(
    'div',
    { class: 'ic kapanis' },
    h('h2', { class: 'baslik' }, t('kapanis_baslik', { year: st.year })),
    h('p', { class: 'metin soluk' }, st.username || t('kapak_zip_adi')),
    h('dl', { class: 'ozet-kart' }, ...sayilar.map(([n, e]) => h('div', { class: 'ozet-oge' }, h('dt', null, e), h('dd', { class: 'ozet-sayi' }, n)))),
    h('p', { class: 'eylemler' }, h('a', { href: ana(), class: 'dugme' }, t('kapanis_basa')), h('a', { href: `${kaynakYolu}/ham`, class: 'dugme ikincil' }, t('kapanis_ham'))),
    paylasBlogu(st),
    markaYazisi(true),
    atifBlogu(),
  );
};

export function slaytlariUret(st: Stats, kaynakYolu: string): HTMLElement[] {
  const siralama: [string, Slayt][] = [
    ['kapak', kapak],
    ['mozaik', mozaik],
    ['sure', toplamSure],
    ['heatmap', heatmap],
    ['hafta', hafta],
    ['maraton', maraton],
    ['mevsim', mevsim],
    ['yas', sinemaYasi],
    ['kisa', kisaFilmler],
    ['obscurity', obscurity],
    ['hot', hotTake],
    ['ulkeler', ulkeler],
    ['kisiler', kisiler],
    ['ag', agSlayti],
    ['oduller', oduller],
    ['kapanis', kapanis(kaynakYolu)],
  ];
  const sonuc: HTMLElement[] = [];
  for (const [anahtar, uret] of siralama) {
    const el = uret(st);
    if (!el) continue;
    el.dataset.slayt = anahtar;
    sonuc.push(el);
  }
  return sonuc;
}
