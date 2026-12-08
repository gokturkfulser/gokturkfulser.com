import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seritSec, spektrumSirala } from './spektrum.ts';
import { hexHsl } from './tema.ts';

const f = (color: string | null, ad = color ?? 'x') => ({ color, ad });

test('spektrumSirala: renksizler elenir, griler sona', () => {
  const s = spektrumSirala([f('#808080'), f(null), f('#0000ff'), f('#ff0000'), f('#00ff00'), f('#f0f0f0')]);
  assert.deepEqual(
    s.map((x) => x.color),
    ['#ff0000', '#00ff00', '#0000ff', '#808080', '#f0f0f0'],
  );
});

test('spektrumSirala: ton artar, kovada açıklık artar', () => {
  const s = spektrumSirala([f('#ff9999'), f('#ff0000'), f('#aa0000'), f('#00cc00')]);
  const k = s.map((x) => x.color);
  assert.ok(k.indexOf('#aa0000') < k.indexOf('#ff0000'));
  assert.ok(k.indexOf('#ff0000') < k.indexOf('#ff9999'));
  assert.equal(k[k.length - 1], '#00cc00');
  const tonlar = s.map((x) => hexHsl(x.color)[0]);
  assert.ok(tonlar[tonlar.length - 1] > tonlar[0]);
});

test('spektrumSirala: aynı girdide aynı çıktı (kararlı)', () => {
  const girdi = [f('#aa3322', 'a'), f('#aa3322', 'b'), f('#aa3322', 'c')];
  assert.deepEqual(
    spektrumSirala(girdi).map((x) => x.ad),
    ['a', 'b', 'c'],
  );
});

test('seritSec: sınır ve sıra', () => {
  const d = Array.from({ length: 10 }, (_, i) => i);
  assert.deepEqual(seritSec(d, 20), d);
  const s = seritSec(d, 4);
  assert.equal(s.length, 4);
  assert.deepEqual([...s].sort((a, b) => a - b), s);
});
