import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ayarCoz, GUVENLI_AYAR } from './ayar.ts';

test('scrape yalnızca scrape_enabled === true ise açık', () => {
  assert.deepEqual(ayarCoz({ scrape_enabled: true }), { scrapeAcik: true });
  assert.deepEqual(ayarCoz({ scrape_enabled: false }), { scrapeAcik: false });
});

test('bozuk ya da eksik gövdede güvenli varsayılan (scrape kapalı)', () => {
  for (const govde of [null, undefined, 42, 'true', {}, { scrape_enabled: 'true' }, { scrape_enabled: 1 }]) {
    assert.deepEqual(ayarCoz(govde), GUVENLI_AYAR);
  }
  assert.equal(GUVENLI_AYAR.scrapeAcik, false);
});
