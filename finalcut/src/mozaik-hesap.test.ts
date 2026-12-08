import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POSTER_ORAN, izgaraHesapla } from './mozaik-hesap.ts';

const W = 350;
const H = 440;

test('20 film: az sütun, büyük posterler', () => {
  const g = izgaraHesapla(20, W, H);
  assert.deepEqual([g.kol, g.satir], [5, 4]);
  assert.ok(g.hucre > 60);
});

test('300 film: yoğun ızgara, hepsi sığar', () => {
  const g = izgaraHesapla(300, W, H);
  assert.deepEqual([g.kol, g.satir], [19, 16]);
  assert.ok(g.kol * g.satir >= 300 && g.kol * g.satir - 300 < g.kol);
});

test('her n için ızgara alana sığar ve poster 2:3 kalır', () => {
  for (const n of [1, 2, 7, 20, 122, 147, 300]) {
    for (const [w, h] of [[W, H], [446, 420], [300, 600]]) {
      const g = izgaraHesapla(n, w, h);
      assert.ok(g.kol * g.satir >= n);
      assert.ok(g.kol * g.hucre + (g.kol - 1) <= w + 1e-6, `${n} genişlik`);
      assert.ok(g.satir * (g.hucre / POSTER_ORAN) + (g.satir - 1) <= h + 1e-6, `${n} yükseklik`);
    }
  }
});

test('boş alan ya da film yoksa güvenli', () => {
  assert.equal(izgaraHesapla(0, W, H).hucre, 0);
  assert.equal(izgaraHesapla(5, 0, H).hucre, 0);
});
