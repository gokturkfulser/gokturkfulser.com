import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ayarCoz, GUVENLI_AYAR } from './ayar.ts';

test('scrape yalnızca scrape_enabled === true ise açık', () => {
  assert.deepEqual(ayarCoz({ scrape_enabled: true }), { scrapeAcik: true, kullanim: null });
  assert.deepEqual(ayarCoz({ scrape_enabled: false }), { scrapeAcik: false, kullanim: null });
});

test('kullanım sayacı: yalnızca iki geçerli sayı varsa', () => {
  assert.deepEqual(ayarCoz({ scrape_enabled: false, usage: { stories: 51, films: 9000, year: 2026 } }).kullanim, { hikaye: 51, film: 9000, yil: 2026 });
  for (const usage of [null, undefined, {}, { stories: '51', films: 1 }, { stories: 51, films: 9 }]) assert.equal(ayarCoz({ scrape_enabled: false, usage }).kullanim, null);
});

test('bozuk ya da eksik gövdede güvenli varsayılan (scrape kapalı)', () => {
  for (const govde of [null, undefined, 42, 'true', {}, { scrape_enabled: 'true' }, { scrape_enabled: 1 }]) {
    assert.deepEqual(ayarCoz(govde), GUVENLI_AYAR);
  }
  assert.equal(GUVENLI_AYAR.scrapeAcik, false);
});
