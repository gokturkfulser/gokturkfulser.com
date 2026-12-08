import assert from 'node:assert/strict';
import { test } from 'node:test';
import { digerDilYolu, rotaCoz } from './rota.ts';

const sayfa = (yol: string) => {
  const s = rotaCoz(yol);
  assert.equal(s.tip, 'sayfa', yol);
  return s.tip === 'sayfa' ? s.rota : (null as never);
};

test('gerçek yollar çözülür (iki dil)', () => {
  assert.deepEqual(sayfa('/'), { tur: 'ana', dil: 'en', kanonik: '/' });
  assert.deepEqual(sayfa('/tr/'), { tur: 'ana', dil: 'tr', kanonik: '/tr/' });
  assert.deepEqual(sayfa('/u/gokturkfulser/2026'), { tur: 'story', dil: 'en', kaynak: 'u', anahtar: 'gokturkfulser', yil: 2026, kanonik: '/u/gokturkfulser/2026' });
  assert.deepEqual(sayfa('/tr/u/gokturkfulser/2026/ham'), { tur: 'ham', dil: 'tr', kaynak: 'u', anahtar: 'gokturkfulser', yil: 2026, kanonik: '/tr/u/gokturkfulser/2026/ham' });
  assert.equal(sayfa('/z/3f2c9a1e-1111-4222-8333-444455556666/2025').tur, 'story');
  assert.equal(sayfa('/z/h3OnikizjI7hOtT__HYa5woeMqHNtbuT/2026').tur, 'story');
  assert.equal(sayfa('/import/3f2c9a1e-1111-4222-8333-444455556666').tur, 'import');
});

test('sonda eğik çizgi ve /tr kanonik biçime yönlendirilir', () => {
  assert.deepEqual(rotaCoz('/tr'), { tip: 'yonlendir', konum: '/tr/' });
  assert.deepEqual(rotaCoz('/u/ab/2026/'), { tip: 'yonlendir', konum: '/u/ab/2026' });
  assert.deepEqual(rotaCoz('/tr/u/ab/2026/ham/'), { tip: 'yonlendir', konum: '/tr/u/ab/2026/ham' });
});

test('saçma yollar gerçek 404', () => {
  for (const y of ['/foo', '/u', '/u/ab', '/u/ab/26', '/u/ab/2026/s/3', '/u/a%20b/2026', '/u//2026', '/z/kisa/2026', '/u/ab/2026/ham/x', '/tr/foo', '/tr/tr/', '/import', '/admin', '/u/ab/3026', '/index.html', '/tr/index.html', '/u/<script>/2026']) {
    assert.equal(rotaCoz(y).tip, 'yok', y);
  }
});

test('öbür dil yolu', () => {
  assert.equal(digerDilYolu('/', 'en'), '/tr/');
  assert.equal(digerDilYolu('/tr/', 'tr'), '/');
  assert.equal(digerDilYolu('/u/a/2026', 'en'), '/tr/u/a/2026');
  assert.equal(digerDilYolu('/tr/u/a/2026', 'tr'), '/u/a/2026');
});
