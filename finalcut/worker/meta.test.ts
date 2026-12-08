import assert from 'node:assert/strict';
import { test } from 'node:test';
import { metaKur, ogGorseli } from './meta.ts';
import { rotaCoz } from './rota.ts';

const rota = (y: string) => {
  const s = rotaCoz(y);
  if (s.tip !== 'sayfa') throw new Error(y);
  return s.rota;
};

test('profil bağlantısı: başlık, görsel, hreflang, canonical', () => {
  const m = metaKur(rota('/tr/u/gokturkfulser/2026'), 'https://finalcut.gokturkfulser.com');
  assert.match(m.baslik, /gokturkfulser/);
  assert.match(m.baslik, /2026/);
  assert.ok(m.ek.includes('og:image" content="https://wrapped.gokturkfulser.com/og/profiles/gokturkfulser/2026.png?dil=tr"'));
  assert.ok(m.ek.includes('rel="canonical" href="https://finalcut.gokturkfulser.com/tr/u/gokturkfulser/2026"'));
  assert.ok(m.ek.includes('hreflang="en" href="https://finalcut.gokturkfulser.com/u/gokturkfulser/2026"'));
  assert.ok(m.ek.includes('twitter:card" content="summary_large_image"'));
  assert.ok(m.ek.includes('og:locale" content="tr_TR"'));
});

test('snapshot bağlantısı yalnızca yılı gösterir', () => {
  const r = rota('/z/3f2c9a1e-1111-4222-8333-444455556666/2025');
  const m = metaKur(r, 'https://x.test');
  assert.ok(!m.baslik.includes('3f2c9a1e') && !m.aciklama.includes('3f2c9a1e'));
  assert.match(m.baslik, /2025/);
  assert.equal(ogGorseli(r), 'https://wrapped.gokturkfulser.com/og/snapshots/3f2c9a1e-1111-4222-8333-444455556666/2025.png');
});

test('kök genel görsel, ham ve import noindex', () => {
  assert.equal(ogGorseli(rota('/')), 'https://wrapped.gokturkfulser.com/og/default.png');
  assert.equal(ogGorseli(rota('/tr/')), 'https://wrapped.gokturkfulser.com/og/default.png?dil=tr');
  assert.ok(metaKur(rota('/u/ab/2026/ham'), 'https://x.test').ek.includes('noindex'));
  assert.ok(!metaKur(rota('/'), 'https://x.test').ek.includes('noindex'));
});
