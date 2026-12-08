import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import type { Stats } from './api.ts';
import { BUYUK_ESIK, KUCUK_ESIK, kontrast } from './tema.ts';

const { window, document } = parseHTML('<!doctype html><html lang="en"><body></body></html>');
Object.assign(globalThis, { window, document, HTMLElement: window.HTMLElement, SVGElement: window.SVGElement, Element: window.Element });
(window as unknown as { matchMedia: unknown }).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
Object.defineProperty(globalThis, 'location', { value: { pathname: '/', search: '', href: 'https://finalcut.test/' }, configurable: true });
const { dortSayi, kartMumkun, kartTemalari, renklerTemasi } = await import('./kartlar.ts');

const PALET = ['#552d1e', '#e8d28a', '#17506e', '#1b305c', '#66552e'];

const stats = (ek: Partial<Stats> = {}): Stats =>
  ({
    username: 'x',
    year: 2026,
    unique_films: 147,
    toplam_sure: { hours: 164 },
    ulkeler: { country_count: 42 },
    hot_take: { index: 32.4 },
    yilin_paleti: { colors: PALET.map((hex, i) => ({ hex, films: 30 - i, example: { slug: 'a', title: 'A', year: 2000 } })) },
    ...ek,
  }) as unknown as Stats;

test('kart temaları: story ile aynı fonksiyonlar; ön plan zeminle >= 4.5:1, her kartta zemin palet temelli', () => {
  const { palet, temalar } = kartTemalari(stats());
  assert.deepEqual(palet, PALET);
  assert.equal(temalar.length, 3);
  for (const t of temalar) assert.ok(kontrast(t.on, t.zemin) >= KUCUK_ESIK, `${t.zemin}/${t.on}`);
  assert.equal(temalar[0].zemin, PALET[0]);
});

test('renkler kartı zemini: 5 renk karesinden biri değil, baskın renk >= 3:1', () => {
  for (const palet of [PALET, ['#e8d28a', '#552d1e', '#17506e'], ['#ffffff', '#000000', '#808080']]) {
    const t = renklerTemasi(palet, palet.slice(0, 5));
    assert.ok(!palet.map((c) => c.toLowerCase()).includes(t.zemin), `zemin ${t.zemin} gösterilen renklerden biri`);
    assert.ok(kontrast(t.zemin, palet[0]) >= BUYUK_ESIK, `${t.zemin} / ${palet[0]}`);
  }
});

test('özet kartı dört sayı: film, saat, ülke, hot take; eksik olan başkasıyla tamamlanır', () => {
  assert.deepEqual(
    dortSayi(stats()).map(([, e]) => e),
    ['films', 'hours', 'countries', 'hot take index'],
  );
  const eksik = dortSayi(stats({ hot_take: null, en_uzun_seri: { days: 9 } } as Partial<Stats>));
  assert.equal(eksik.length, 4);
  assert.ok(eksik.some(([, e]) => e === 'day streak'));
  assert.ok(dortSayi(stats({ ulkeler: null, hot_take: null } as Partial<Stats>)).length >= 2);
});

test('kart seçenekleri veri yoksa gösterilmez', () => {
  assert.ok(kartMumkun('ozet', stats()));
  assert.ok(kartMumkun('renkler', stats()));
  assert.ok(!kartMumkun('renkler', stats({ yilin_paleti: null } as Partial<Stats>)));
  assert.ok(!kartMumkun('top5', stats()));
  const f = { slug: 'a', title: 'A', year: 2000, rating: 5, liked: null, diff: null, watched_date: '2026-01-01' };
  assert.ok(kartMumkun('top5', stats({ favoriler: { films: [f, f, f] } } as Partial<Stats>)));
});
