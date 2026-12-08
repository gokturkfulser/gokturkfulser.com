import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filmKm, giris, gunDaireleri, haneler, sayacDegeri, tohumluKaristir, tohumluRastgele, yavaslayan, yilGunu } from './hareket.ts';

test('tohumluRastgele: aynı tohum aynı dizi, farklı tohum farklı', () => {
  const a = tohumluRastgele(7);
  const b = tohumluRastgele(7);
  const c = tohumluRastgele(8);
  const x = [a(), a(), a()];
  assert.deepEqual(x, [b(), b(), b()]);
  assert.notDeepEqual(x, [c(), c(), c()]);
  assert.ok(x.every((v) => v >= 0 && v < 1));
});

test('tohumluKaristir: permütasyon, tekrarlanabilir, girdiye dokunmaz', () => {
  const d = [1, 2, 3, 4, 5, 6, 7, 8];
  const k = tohumluKaristir(d, 42);
  assert.deepEqual([...k].sort((a, b) => a - b), d);
  assert.deepEqual(k, tohumluKaristir(d, 42));
  assert.deepEqual(d, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('yavaslayan/sayacDegeri: 0 ve 1 uçları, tek yönlü, başta hızlı', () => {
  assert.equal(yavaslayan(0), 0);
  assert.equal(yavaslayan(1), 1);
  assert.equal(sayacDegeri(0, 164), 0);
  assert.equal(sayacDegeri(1, 164), 164);
  assert.ok(sayacDegeri(0.25, 164) > 164 * 0.5, 'ilk çeyrekte yarıdan fazlası');
  let onceki = -1;
  for (let i = 0; i <= 20; i++) {
    const v = sayacDegeri(i / 20, 164);
    assert.ok(v >= onceki);
    onceki = v;
  }
});

test('haneler', () => {
  assert.deepEqual(haneler(164), [1, 6, 4]);
  assert.deepEqual(haneler(0), [0]);
  assert.deepEqual(haneler(1203.7), [1, 2, 0, 3]);
});

test('gunDaireleri: 164 saat = 6 tam + 0,83; en çok 7', () => {
  const g = gunDaireleri(164);
  assert.equal(g.oranlar.length, 7);
  assert.deepEqual(g.oranlar.slice(0, 6), [1, 1, 1, 1, 1, 1]);
  assert.ok(Math.abs(g.oranlar[6] - (164 / 24 - 6)) < 1e-9);
  assert.equal(g.kalanGun, 0);
  assert.equal(gunDaireleri(48).oranlar.length, 2);
  assert.equal(gunDaireleri(10).oranlar.length, 1);
  const buyuk = gunDaireleri(24 * 20);
  assert.equal(buyuk.oranlar.length, 7);
  assert.ok(buyuk.kalanGun > 0);
});

test('filmKm: 164 saat ≈ 270 km (35 mm, 90 ft/dk)', () => {
  assert.ok(Math.abs(filmKm(164 * 60) - 270) < 0.5);
});

test('giris: 40 ms aralık, üst sınır', () => {
  assert.equal(giris(0), 0);
  assert.equal(giris(3), 120);
  assert.equal(giris(100), 600);
});

test('yilGunu', () => {
  assert.equal(yilGunu(2026, 0), '2026-01-01');
  assert.equal(yilGunu(2026, 364), '2026-12-31');
});
