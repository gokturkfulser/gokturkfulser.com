// Story slaytları: her biri TAM EKRAN tek renk, tek mesaj, dev tipografi (kart/kenarlık/sol çizgi yok).
// Slayt tanımı: veri var mı (`var`) + üretici; tema (renk) sıra belli olduktan sonra `temalariDagit` ile verilir.
// Metin yalnızca metinler.ts'ten. Görselin tablo karşılığı .sr-only. Açıklama/"hesaba katılmayan" notları "i" panelinde.
import { posterUrl, type FarkFilm, type Kisi, type Stats } from './api.ts';
import { agGrafigi } from './ag.ts';
import { ayAdi, dilAdi, gunAy, gunKisa, ondalik, puan, sureHm, ulkeAdi, utc } from './bicim.ts';
import { endeks, olcek, srTablo, sutunlar } from './grafik.ts';
import { dunyaHaritasi } from './harita.ts';
import { filmAdi, odulSatirlari, yuzde } from './ozet-veri.ts';
import { LOCALE, buyuk, sayi, t, tn, turAdi } from './metinler.ts';
import { posterKutu } from './poster.ts';
import { favorilerSlayt } from './sahne-favoriler.ts';
import { jenerikSlayt, odullerSlayt } from './sahne-final.ts';
import { kapakSlayt, renklerSlayt, posterliFilmler } from './sahne-kapak.ts';
import { sureSlayt, takvimSlayt } from './sahne-sure.ts';
import { ara, baslik, dev, dipnot, ic, kelime, metin, slaytKok, sonra, varsayilanGiris, type Baglam, type Slayt } from './slayt.ts';
import { temalariDagit, type TemaIstegi } from './tema.ts';
import { h } from './dom.ts';

export type { Slayt } from './slayt.ts';

const kucuk = (m: string): string => m.toLocaleLowerCase(LOCALE);
const ilkHarf = (m: number): string => buyuk(ayAdi(m)).slice(0, 1);
const film = filmAdi;

function gunEkle(iso: string, n: number): string {
  return new Date(utc(iso).getTime() + n * 86400000).toISOString().slice(0, 10);
}

function varsayilan(anahtar: string, b: Baglam, el: HTMLElement): Slayt {
  return { anahtar, el, tema: b.tema, oynat: varsayilanGiris(el) };
}

/** Solda küçük poster, sağda içerik (sınırsız satır: kart/kenarlık yok). */
function posterli(f: Parameters<typeof posterKutu>[0], sinif: string, ...icerik: (HTMLElement | null)[]): HTMLElement {
  const el = h('div', { class: `${sinif} posterli` }, posterKutu(f, 'w92', 'poster-kucuk'), h('div', { class: 'posterli-icerik' }, ...icerik));
  el.setAttribute('data-g', '');
  return el;
}

const veri = <T extends Element>(el: T): T => {
  el.setAttribute('data-g', '');
  return el;
};

// ---------- 5. en yoğun hafta ----------
function haftaSlayt(b: Baglam): Slayt {
  const { st } = b;
  const w = st.en_yogun_hafta!;
  const gunler: string[] = [];
  for (let g = w.start; g <= w.end; g = gunEkle(g, 1)) gunler.push(g);
  const sut = gunler.map((g) => {
    const f = w.films.filter((x) => x.watched_date === g);
    const uzun = f.filter((x) => x.duration === 'long').length;
    return { etiket: buyuk(gunKisa(g)), deger: uzun, diger: f.length - uzun };
  });
  const el = slaytKok(
    'hafta',
    ic(
      ara(t('s_hafta_ara')),
      dev(String(w.long_count)),
      sonra(t('s_hafta_sonra')),
      metin(`${gunAy(w.start)} – ${gunAy(w.end)}`),
      w.short_count > 0 ? metin(tn('hafta_kisa', w.short_count), 'soluk') : null,
      veri(sutunlar(sut, t('hafta_gunler_etiket'))),
      srTablo(t('hafta_gunler_etiket'), [t('hafta_tablo_gun'), t('hafta_tablo_film')], w.films.map((f) => [gunAy(f.watched_date), film(f)])),
    ),
    dipnot(t('hafta_dipnot', { year: st.year }), t('hafta_lejant')),
  );
  return varsayilan('hafta', b, el);
}

// ---------- 6. maraton ----------
function maratonSlayt(b: Baglam): Slayt {
  const m = b.st.maraton_gunleri!;
  const top = m.top;
  const gorunen = top.films.slice(0, 6);
  const el = slaytKok(
    'maraton',
    ic(
      ara(t('s_maraton_ara')),
      dev(String(top.count)),
      metin(t('maraton_ozet', { date: gunAy(top.date), count: top.count, sure: sureHm(top.runtime_minutes) })),
      veri(h('div', { class: 'poster-seridi' }, ...gorunen.map((f) => posterKutu(f, 'w92', 'poster-kucuk')))),
      veri(
        h(
          'ol',
          { class: 'film-listesi' },
          ...gorunen.slice(0, 3).map((f) => h('li', null, film(f))),
          top.films.length > 3 ? h('li', { class: 'soluk' }, t('maraton_diger', { n: top.films.length - 3 })) : null,
        ),
      ),
      metin(tn('maraton_gun', m.days.length), 'soluk'),
    ),
    dipnot(t('maraton_dipnot', { n: m.excluded['no_runtime'] ?? 0 })),
  );
  return varsayilan('maraton', b, el);
}

// ---------- 7. mevsimsellik ----------
function mevsimSlayt(b: Baglam): Slayt {
  const m = b.st.mevsimsellik!;
  const bulgu = m.findings[0];
  const ikinci = m.findings[1];
  const tur = turAdi(bulgu.genre);
  const grafikBaslik = t('mevsim_grafik', { genre: tur });
  const vurgu = t('mevsim_vurgu', { month: ayAdi(bulgu.month), count: bulgu.count });
  const el = slaytKok(
    'mevsim',
    ic(
      ara(t('s_mevsim_ara', { genre: kucuk(tur) })),
      kelime(ayAdi(bulgu.month)),
      metin(t('mevsim_ozet', { month: ayAdi(bulgu.month), count: bulgu.count, genre: kucuk(tur), lift: ondalik(bulgu.lift, 1) })),
      ikinci ? metin(t('mevsim_ikinci', { genre: kucuk(turAdi(ikinci.genre)), month: ayAdi(ikinci.month), lift: ondalik(ikinci.lift, 1) }), 'soluk') : null,
      veri(sutunlar(m.months.map((a) => ({ etiket: ilkHarf(a.month), deger: a.genres[bulgu.genre] ?? 0, vurgu: a.month === bulgu.month })), `${grafikBaslik}. ${vurgu}`)),
      srTablo(grafikBaslik, [t('mevsim_tablo_ay'), t('mevsim_tablo_film')], m.months.map((a) => [a.month === bulgu.month ? `${ayAdi(a.month)} *` : ayAdi(a.month), a.genres[bulgu.genre] ?? 0])),
    ),
    dipnot(t('mevsim_dipnot', { counted: sayi(m.counted), excluded: sayi(m.excluded['no_genres'] ?? 0) })),
  );
  return varsayilan('mevsim', b, el);
}

// ---------- 8. sinema yaşı ----------
export function yasSlayt(b: Baglam): Slayt {
  const { st } = b;
  const m = st.sinema_yasi!;
  const sut = m.decades.map((d, i, a) => ({ etiket: a.length > 8 && i % 2 === 1 ? '' : String(d.decade), deger: d.count }));
  const guncel = m.cerceve === 'guncel';
  const el = slaytKok(
    'yas',
    ic(
      ara(guncel ? t('s_yas_guncel_ara') : t('s_yas_ara')),
      dev(guncel ? yuzde(m.recent_share) : String(Math.round(m.median_age))),
      sonra(guncel ? t('s_yas_guncel_sonra') : t('s_yas_sonra')),
      metin(guncel ? t('yas_guncel_median', { yil: tn('yas_yil', Math.round(m.median_age)) }) : t('yas_hipotetik', { age: Math.round(m.hypothetical_age) })),
      posterli(m.oldest.film, 'oge', h('p', { class: 't-metin soluk' }, t('yas_en_eski', { title: m.oldest.film.title, year: m.oldest.film.year ?? '?' }))),
      veri(sutunlar(sut, t('yas_onyil_etiket'))),
      srTablo(t('yas_onyil_etiket'), [t('yas_tablo_onyil'), t('yas_tablo_film')], m.decades.map((d) => [t('yas_onyil', { decade: d.decade }), d.count])),
    ),
    dipnot(t('yas_dipnot', { counted: sayi(m.counted), excluded: sayi(m.excluded['no_release_date'] ?? 0) })),
  );
  return varsayilan('yas', b, el);
}

// ---------- 9. kısa filmler ----------
function kisaSlayt(b: Baglam): Slayt {
  const k = b.st.kisa_filmler!;
  const seri = k.series;
  const el = slaytKok(
    'kisa',
    ic(
      ara(t('s_kisa_ara')),
      dev(String(k.count)),
      sonra(t('s_kisa_sonra')),
      metin(t('kisa_sure', { sure: sureHm(k.minutes) })),
      seri ? metin(tn('kisa_seri_baslik', seri.count, { name: seri.name })) : null,
      seri && k.second_series ? metin(tn('kisa_seri_ikinci', k.second_series.count, { name: k.second_series.name }), 'soluk') : null,
      k.unknown_episodes > 0 ? metin(tn('kisa_bilinmeyen', k.unknown_episodes), 'soluk') : null,
    ),
    dipnot(t('kisa_dipnot', { n: sayi(k.excluded['no_runtime'] ?? 0) })),
  );
  return varsayilan('kisa', b, el);
}

// ---------- 10. obscurity ----------
function obscuritySlayt(b: Baglam): Slayt {
  const m = b.st.obscurity!;
  const anahtar = m.label === 'mainstream' ? 'obs_baslik_mainstream' : m.label === 'niche' ? 'obs_baslik_niche' : 'obs_baslik_balanced';
  const el = slaytKok(
    'obscurity',
    ic(
      kelime(t(anahtar), 'obs-kelime'),
      metin(tn('obs_medyan', m.median_votes, { votes: sayi(m.median_votes) })),
      posterli(m.most_obscure, 'oge', h('p', { class: 't-metin' }, tn('obs_en_nis', m.most_obscure_votes, { title: film(m.most_obscure), votes: sayi(m.most_obscure_votes) }))),
      veri(olcek(m.median_log10 / 6, t('obs_olcek_alt'), t('obs_olcek_ust'), t('obs_olcek_etiket'))),
      srTablo(t('obs_olcek_etiket'), ['TMDB'], [[sayi(m.median_votes)]]),
    ),
    dipnot(t('obs_dipnot', { counted: sayi(m.counted), excluded: sayi((m.excluded['no_tmdb'] ?? 0) + (m.excluded['no_votes'] ?? 0)) })),
  );
  return varsayilan('obscurity', b, el);
}

// ---------- 11. hot take ----------
function farkFilmi(etiket: string, f: FarkFilm): HTMLElement {
  return posterli(
    f.film,
    'oge',
    h('p', { class: 't-ara oge-etiket' }, etiket),
    h('p', { class: 't-metin oge-baslik' }, film(f.film)),
    h('p', { class: 't-metin soluk' }, t('hot_film_ozet', { rating: puan(f.rating), avg: ondalik(f.vote_average, 1), votes: sayi(f.vote_count) })),
  );
}

function hotSlayt(b: Baglam): Slayt {
  const m = b.st.hot_take!;
  const yon = m.mean_diff > 0.3 ? 'hot_yon_comert' : m.mean_diff < -0.3 ? 'hot_yon_cimri' : 'hot_yon_denge';
  const begenmedigin = m.begenmedigin_tur === 'classic' ? 'hot_begenmedigin_classic' : 'hot_begenmedigin_crowd';
  const x = m.excluded;
  const el = slaytKok(
    'hot',
    ic(
      ara(t('s_hot_ara')),
      dev(sayi(Math.round(m.index))),
      metin(t('hot_ozet', { diff: ondalik(m.mean_abs_diff, 1) })),
      metin(t(yon), 'soluk'),
      veri(endeks(m.index, t('hot_etiket'))),
      m.sevdigin_kotu_film ? farkFilmi(t('hot_sevdigin'), m.sevdigin_kotu_film) : null,
      m.begenmedigin_klasik ? farkFilmi(t(begenmedigin), m.begenmedigin_klasik) : null,
      srTablo(t('hot_etiket'), ['index'], [[sayi(m.index)]]),
    ),
    dipnot(t('hot_dipnot', { eligible: sayi(m.eligible), unrated: sayi(x['unrated'] ?? 0), no_tmdb: sayi(x['no_tmdb'] ?? 0), low_votes: sayi(x['low_votes'] ?? 0) })),
  );
  return varsayilan('hot', b, el);
}

// ---------- 12. ülkeler ----------
function liste(basl: string, girdiler: [string, number][]): HTMLElement {
  return h('div', { class: 'liste' }, h('h3', { class: 't-ara' }, basl), h('ol', null, ...girdiler.slice(0, 3).map(([ad, n]) => h('li', null, h('span', null, ad), h('span', { class: 'n' }, tn('ulke_film', n))))));
}

function ulkeSlayt(b: Baglam): Slayt {
  const st = b.st;
  const u = st.ulkeler!;
  const d = st.diller;
  const ulkeListe = Object.entries(u.countries);
  const dilListe = d ? Object.entries(d.languages) : [];
  const topla = (x?: Record<string, number>): number => Object.values(x ?? {}).reduce((a, c) => a + c, 0);
  const el = slaytKok(
    'ulkeler',
    ic(
      ara(t('s_ulke_ara')),
      dev(String(u.country_count)),
      sonra(t('s_ulke_sonra')),
      veri(dunyaHaritasi(u.countries, t('ulke_harita_etiket'))),
      veri(h('div', { class: 'listeler' }, liste(t('ulke_liste'), ulkeListe.map(([k, n]) => [ulkeAdi(k), n])), d ? liste(t('dil_liste'), dilListe.map(([k, n]) => [dilAdi(k), n])) : null)),
      srTablo(t('ulke_harita_etiket'), ['', '#'], [...ulkeListe.map(([k, n]) => [ulkeAdi(k), n]), ...dilListe.map(([k, n]) => [dilAdi(k), n])]),
    ),
    dipnot(t('ulke_dipnot', { c: sayi(u.counted), cx: sayi(topla(u.excluded)), l: sayi(d?.counted ?? 0), lx: sayi(topla(d?.excluded)) })),
  );
  return varsayilan('ulkeler', b, el);
}

// ---------- 13. kişiler + ağ ----------
function kisiBlogu(etiket: string, k: Kisi): HTMLElement {
  return veri(
    h(
      'div',
      { class: 'kisi' },
      h('p', { class: 't-ara' }, etiket),
      h('p', { class: 't-baslik kisi-ad' }, k.name),
      h('p', { class: 't-metin soluk' }, `${tn('kisi_film', k.films)} · ${k.avg_rating === null ? t('kisi_ort_yok') : t('kisi_ort', { avg: puan(k.avg_rating) })}`),
    ),
  );
}

function kisilerSlayt(b: Baglam): Slayt {
  const st = b.st;
  const k = st.kisiler;
  const a = st.ag;
  const vurgular = new Set<string>([k?.yonetmen?.name, k?.oyuncu?.name].filter((x): x is string => !!x));
  const sonuc = a ? agGrafigi(a, vurgular, t('ag_etiket')) : null;
  const komsular = new Map<string, string[]>();
  for (const e of sonuc?.edges ?? []) {
    komsular.set(e.a, [...(komsular.get(e.a) ?? []), e.b]);
    komsular.set(e.b, [...(komsular.get(e.b) ?? []), e.a]);
  }
  const el = slaytKok(
    'kisiler',
    ic(
      ara(t('s_kisi_ara')),
      k?.yonetmen ? kisiBlogu(t('kisi_yonetmen'), k.yonetmen) : null,
      k?.oyuncu ? kisiBlogu(t('kisi_oyuncu'), k.oyuncu) : null,
      sonuc ? veri(sonuc.svg) : null,
      sonuc ? metin(t('ag_ozet', { people: sonuc.nodes.length, links: sonuc.edges.length }), 'soluk') : null,
      srTablo(t('kisi_baslik'), ['', 'film'], [k?.yonetmen, k?.oyuncu].filter((x): x is Kisi => !!x).flatMap((x) => x.film_refs.map((f) => [x.name, film(f)]))),
      sonuc
        ? srTablo(
            t('ag_baslik'),
            [t('ag_tablo_kisi'), t('ag_tablo_rol'), t('ag_tablo_film'), t('ag_tablo_baglanti')],
            sonuc.nodes.map((n) => [n.id, t(n.role === 'director' ? 'ag_rol_director' : 'ag_rol_actor'), n.films, (komsular.get(n.id) ?? []).join(', ')]),
          )
        : null,
    ),
    dipnot(t('kisi_dipnot'), ...(sonuc ? [t('ag_dipnot')] : [])),
  );
  return varsayilan('kisiler', b, el);
}

// ---------- tanımlar ----------
type Tanim = {
  anahtar: string;
  istek: TemaIstegi;
  var: (st: Stats) => boolean;
  uret: (b: Baglam) => Slayt | null;
};

const TANIMLAR: Tanim[] = [
  { anahtar: 'kapak', istek: { tur: 'kullanici' }, var: () => true, uret: kapakSlayt },
  { anahtar: 'renkler', istek: { tur: 'kullanici', zemin: 1 }, var: (st) => (st.yilin_paleti?.colors.length ?? 0) >= 3 && posterliFilmler(st).length >= 8, uret: renklerSlayt },
  { anahtar: 'sure', istek: { tur: 'kullanici' }, var: (st) => !!st.toplam_sure && st.toplam_sure.minutes > 0, uret: sureSlayt },
  { anahtar: 'takvim', istek: { tur: 'kullanici' }, var: (st) => !!st.heatmap, uret: takvimSlayt },
  { anahtar: 'hafta', istek: { tur: 'kullanici' }, var: (st) => !!st.en_yogun_hafta, uret: haftaSlayt },
  { anahtar: 'maraton', istek: { tur: 'kullanici' }, var: (st) => !!st.maraton_gunleri, uret: maratonSlayt },
  { anahtar: 'mevsim', istek: { tur: 'kullanici' }, var: (st) => !!st.mevsimsellik?.findings[0], uret: mevsimSlayt },
  { anahtar: 'yas', istek: { tur: 'kullanici' }, var: (st) => !!st.sinema_yasi, uret: yasSlayt },
  { anahtar: 'kisa', istek: { tur: 'kullanici' }, var: (st) => !!st.kisa_filmler, uret: kisaSlayt },
  { anahtar: 'obscurity', istek: { tur: 'sabit', ad: 'riso', surum: 0 }, var: (st) => !!st.obscurity, uret: obscuritySlayt },
  { anahtar: 'hot', istek: { tur: 'sabit', ad: 'riso', surum: 1 }, var: (st) => !!st.hot_take, uret: hotSlayt },
  { anahtar: 'ulkeler', istek: { tur: 'sabit', ad: 'night', surum: 0 }, var: (st) => !!st.ulkeler, uret: ulkeSlayt },
  { anahtar: 'kisiler', istek: { tur: 'sabit', ad: 'night', surum: 1 }, var: (st) => !!st.kisiler || !!st.ag, uret: kisilerSlayt },
  { anahtar: 'favoriler', istek: { tur: 'kullanici' }, var: (st) => (st.favoriler?.films.length ?? 0) >= 3, uret: favorilerSlayt },
  { anahtar: 'oduller', istek: { tur: 'sabit', ad: 'velvet', surum: 0 }, var: (st) => odulSatirlari(st).length > 0, uret: odullerSlayt },
  { anahtar: 'jenerik', istek: { tur: 'sabit', ad: 'velvet', surum: 1 }, var: () => true, uret: jenerikSlayt },
];

/** Veri olan slaytlar sırayla; temalar (zemin/ön plan) komşu slaytlar farklı olacak şekilde dağıtılır. */
export function slaytlariUret(st: Stats, kaynakYolu: string): Slayt[] {
  const palet = (st.yilin_paleti?.colors ?? []).map((c) => c.hex.toLowerCase());
  const varOlan = TANIMLAR.filter((d) => d.var(st));
  const temalar = temalariDagit(palet, varOlan.map((d) => d.istek));
  const sonuc: Slayt[] = [];
  varOlan.forEach((d, i) => {
    const s = d.uret({ st, tema: temalar[i], palet: palet.length > 0 ? palet : [], yol: kaynakYolu });
    if (!s) return;
    s.el.dataset.slayt = d.anahtar;
    sonuc.push(s);
  });
  return sonuc;
}

export { posterUrl };
