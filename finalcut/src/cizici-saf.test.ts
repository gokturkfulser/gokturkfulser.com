import assert from 'node:assert/strict';
import { test } from 'node:test';
import { golgeCoz, kaplaKaynak, renkCoz, seritliZemin, sigdirKutu } from './cizici-saf.ts';

test('kaplaKaynak: geniş kaynak yanlardan, uzun kaynak üstten alttan kırpılır, ortalı', () => {
  assert.deepEqual(kaplaKaynak(200, 100, 50, 50), { x: 50, y: 0, w: 100, h: 100 });
  assert.deepEqual(kaplaKaynak(100, 200, 50, 50), { x: 0, y: 50, w: 100, h: 100 });
  assert.deepEqual(kaplaKaynak(500, 750, 100, 150), { x: 0, y: 0, w: 500, h: 750 });
});

test('sigdirKutu: viewBox en-boy oranı korunur, ortalanır', () => {
  assert.deepEqual(sigdirKutu({ x: 0, y: 0, w: 100, h: 50 }, { x: 10, y: 10, w: 200, h: 200 }), { olcek: 2, x: 10, y: 60 });
});

test('renkCoz: color-mix çıktısı rgba olur, saydam null', () => {
  assert.equal(renkCoz('color(srgb 1 0 0.5 / 0.14)'), 'rgba(255, 0, 128, 0.14)');
  assert.equal(renkCoz('color(srgb 0 0 0)'), 'rgba(0, 0, 0, 1)');
  assert.equal(renkCoz('rgb(1, 2, 3)'), 'rgb(1, 2, 3)');
  assert.equal(renkCoz('rgba(0, 0, 0, 0)'), null);
  assert.equal(renkCoz('none'), null);
});

test('seritliZemin: perde şeritleri; tanınmayan gradient null', () => {
  assert.deepEqual(seritliZemin('repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.28) 0px, rgba(0, 0, 0, 0.28) 10px, rgba(255, 255, 255, 0.05) 10px, rgba(255, 255, 255, 0.05) 20px), none')?.map((s) => s.son), [10, 20]);
  assert.deepEqual(seritliZemin('repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.28) 0px 10px, rgba(255, 255, 255, 0.05) 10px 20px)'), [
    { renk: 'rgba(0, 0, 0, 0.28)', bas: 0, son: 10 },
    { renk: 'rgba(255, 255, 255, 0.05)', bas: 10, son: 20 },
  ]);
  assert.equal(seritliZemin('linear-gradient(red, blue)'), null);
});

test('golgeCoz: box-shadow, text-shadow ve drop-shadow', () => {
  assert.deepEqual(golgeCoz('rgba(10, 10, 10, 0.82) 0px 0px 0px 1728px'), { renk: 'rgba(10, 10, 10, 0.82)', x: 0, y: 0, bulanik: 0, yayilma: 1728 });
  assert.equal(golgeCoz('drop-shadow(rgba(0, 0, 0, 0.55) 0px 19px 22.4px)')?.bulanik, 22.4);
  assert.equal(golgeCoz('none'), null);
});
