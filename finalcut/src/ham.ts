// Ham veri görünümü (/u|z/<anahtar>/<yil>/ham): Faz 1 doğrulama tablosu.
import {
  ApiError,
  getYil,
  silSnapshot,
  tokenOku,
  tokenSil,
  type FilmInfo,
  type Kaynak,
  type YearData,
} from './api.ts';
import { sayfa } from './ana.ts';
import { sureHm } from './bicim.ts';
import { sayi, hataMetni, t } from './metinler.ts';
import { h } from './dom.ts';
import { ana, git, storyYolu } from './yollar.ts';

function eslesme(f: FilmInfo): string {
  if (f.tmdb_id === null) return '—';
  const kaynak =
    f.tmdb_match === 'search'
      ? t('ham_arama', { pct: Math.round((f.tmdb_match_confidence ?? 0) * 100) })
      : 'letterboxd';
  return `${f.tmdb_id} (${kaynak})`;
}

const hata = (kod: string) => h('p', { class: 'hata', role: 'alert' }, hataMetni(kod));

export async function hamGorunum(kok: HTMLElement, kaynak: Kaynak, yil: number): Promise<void> {
  const etiket = kaynak.tur === 'u' ? kaynak.anahtar : 'ZIP';
  const storyAdresi = storyYolu(kaynak, yil);
  sayfa(kok, h('p', { role: 'status' }, t('yukleniyor')));
  let v: YearData;
  try {
    v = await getYil(kaynak, yil);
  } catch (e) {
    sayfa(
      kok,
      h('h1', null, `${etiket} · ${yil}`),
      hata(e instanceof ApiError ? e.code : 'bilinmeyen'),
      h('p', null, h('a', { href: ana() }, t('basa_don'))),
    );
    return;
  }
  const c = v.counts;
  const ozet: [string, string][] = [
    [t('ham_g_kayit'), sayi(c.diary_entries)],
    [t('ham_g_benzersiz'), sayi(c.unique_films)],
    [t('ham_g_rewatch'), sayi(c.rewatches)],
    [t('ham_g_yorum'), sayi(c.reviews)],
    [t('ham_g_puanli'), sayi(c.rated_entries)],
    [t('ham_g_begeni'), c.liked_entries === null ? t('ham_g_begeni_yok') : sayi(c.liked_entries)],
    [
      t('ham_g_sure'),
      `${sayi(c.total_runtime_minutes)} · ${sureHm(c.total_runtime_minutes)}` +
        (c.entries_without_runtime ? ` · ${t('ham_g_sure_eksik', { n: c.entries_without_runtime })}` : ''),
    ],
    [t('ham_g_watchlist'), v.watchlist_available ? sayi(c.watchlist) : t('ham_g_watchlist_yok')],
    [t('ham_g_kaynak'), t('ham_g_kaynak_deger', { diary: v.sources['diary'] ?? '—', watchlist: v.sources['watchlist'] ?? '—' })],
  ];

  const basliklar = [
    'ham_kolon_tarih',
    'ham_kolon_film',
    'ham_kolon_yil',
    'ham_kolon_puan',
    'ham_kolon_yeniden',
    'ham_kolon_begeni',
    'ham_kolon_yorum',
    'ham_kolon_etiket',
    'ham_kolon_kaynak',
    'ham_kolon_tmdb',
    'ham_kolon_sure',
  ] as const;
  const tablo = h(
    'table',
    { class: 'veri' },
    h('caption', null, t('ham_tablo', { n: sayi(v.diary.length) })),
    h('thead', null, h('tr', null, ...basliklar.map((b) => h('th', { scope: 'col' }, t(b))))),
    h(
      'tbody',
      null,
      ...v.diary.map((d) =>
        h(
          'tr',
          null,
          h('td', null, d.watched_date),
          h('td', null, d.film.title),
          h('td', null, d.film.year === null ? '—' : String(d.film.year)),
          h('td', null, d.rating === null ? '—' : String(d.rating)),
          h('td', null, d.rewatch ? t('ham_evet') : ''),
          h('td', null, d.liked === null ? '?' : d.liked ? t('ham_evet') : ''),
          h('td', null, d.has_review ? t('ham_var') : ''),
          h('td', null, d.tags.join(', ')),
          h('td', null, d.source),
          h('td', null, eslesme(d.film)),
          h('td', null, d.film.runtime === null ? '—' : String(d.film.runtime)),
        ),
      ),
    ),
  );

  const token = kaynak.tur === 'z' ? tokenOku(kaynak.anahtar) : null;
  const silAlani = h('div', { class: 'sil-alani' });
  if (kaynak.tur === 'z') {
    silAlani.append(h('p', { class: 'ozet' }, t('story_link_notu')));
    if (token) {
      const dugme = h('button', { type: 'button', class: 'ikincil' }, t('story_sil'));
      dugme.addEventListener('click', async () => {
        if (!confirm(t('story_sil_onay'))) return;
        try {
          await silSnapshot(kaynak.anahtar, token);
          tokenSil(kaynak.anahtar);
          git(ana());
        } catch (e) {
          silAlani.append(hata(e instanceof ApiError ? e.code : 'bilinmeyen'));
        }
      });
      silAlani.append(dugme);
    }
  }

  sayfa(
    kok,
    h('p', null, h('a', { href: storyAdresi }, t('ham_story_link')), ' · ', h('a', { href: ana() }, t('basa_don'))),
    h('h1', null, t('ham_baslik', { etiket: `${v.username || etiket} · ${v.year}` })),
    silAlani,
    h('h2', null, t('ham_ozet_baslik')),
    h('dl', { class: 'ozet-liste' }, ...ozet.flatMap(([k, d]) => [h('dt', null, k), h('dd', null, d)])),
    h('h2', null, t('ham_dagilim')),
    h(
      'table',
      { class: 'veri dar' },
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, t('ham_kolon_puan')), h('th', { scope: 'col' }, '#'))),
      h(
        'tbody',
        null,
        ...Object.entries(c.rating_distribution).map(([p, n]) =>
          h('tr', null, h('td', null, p === 'unrated' ? t('ham_puansiz') : p), h('td', null, String(n))),
        ),
      ),
    ),
    h('h2', null, t('ham_eslesmeyen', { n: c.tmdb_unmatched_films })),
    v.tmdb_unmatched.length
      ? h(
          'ul',
          null,
          ...v.tmdb_unmatched.map((f) => {
            const ad = `${f.title}${f.year ? ` (${f.year})` : ` (${t('ham_yil_yok')})`}`;
            const a = f.tmdb_candidate;
            const aday = a
              ? ` — ${t('ham_aday', { title: a.title ?? String(a.id), pct: Math.round(a.score * 100) })}`
              : ` — ${t('ham_aday_yok')}`;
            return h('li', null, ad + aday);
          }),
        )
      : h('p', null, t('ham_hepsi_eslesti')),
    h('div', { class: 'tablo-kap', tabindex: '0', role: 'region', 'aria-label': t('ham_tablo_etiket') }, tablo),
  );
}
