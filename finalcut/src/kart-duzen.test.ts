import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KART_H, KART_W, KENAR, metniSar, ozetDuzeni, renklerDuzeni, sigan, top5Duzeni, type Kutu } from './kart-duzen.ts';

const olc = (m: string): number => m.length * 10; // her harf 10 px

const icinde = (k: Kutu): boolean => k.x >= KENAR - 0.01 && k.x + k.w <= KART_W - KENAR + 0.01 && k.y >= 0 && k.y + k.h <= KART_H;
const kesisir = (a: Kutu, b: Kutu): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('metniSar: kelime sarma, satır sınırı ve kesme', () => {
  assert.deepEqual(metniSar(olc, 'Lessons of Darkness', 1000, 3), { satirlar: ['Lessons of Darkness'], kesildi: false });
  assert.deepEqual(metniSar(olc, 'one two three four', 80, 3).satirlar, ['one two', 'three', 'four']);
  const k = metniSar(olc, 'a b c d e f g h i j k l', 40, 2);
  assert.equal(k.satirlar.length, 2);
  assert.equal(k.kesildi, true);
  assert.ok(k.satirlar[1].endsWith('…'));
  assert.ok(k.satirlar.every((s) => olc(s) <= 40));
});

test('metniSar: sığmayan tek kelime harf harf bölünür, boş metin boş', () => {
  const s = metniSar(olc, 'Supercalifragilistic', 80, 4);
  assert.ok(s.satirlar.length >= 2 && s.satirlar.every((x) => olc(x) <= 80));
  assert.equal(s.satirlar.join(''), 'Supercalifragilistic');
  assert.deepEqual(metniSar(olc, '', 100, 2), { satirlar: [], kesildi: false });
});

test('sigan: sığana dek küçülür, alt sınırın altına inmez', () => {
  const b = (m: string, boyut: number): number => m.length * boyut * 0.5;
  assert.equal(sigan(b, 'abcd', 1000, 100, 20), 100);
  const k = sigan(b, 'a'.repeat(40), 400, 100, 20);
  assert.ok(k < 100 && b('a'.repeat(40), k) <= 400);
  assert.equal(sigan(b, 'a'.repeat(400), 100, 100, 20), 20);
});

const tuvalIcinde = (k: Kutu): boolean => k.x >= 0 && k.x + k.w <= KART_W && k.y >= 0 && k.y + k.h <= KART_H;

test('özet düzeni: 1-4 sayı hücresi kenar boşluğunda, birbirine ve bandına/atfa değmez', () => {
  for (const n of [1, 2, 3, 4, 6]) {
    const d = ozetDuzeni(n);
    assert.equal(d.hucreler.length, Math.min(4, n));
    assert.ok(d.hucreler.every(icinde));
    for (let i = 1; i < d.hucreler.length; i++) assert.ok(!kesisir(d.hucreler[i - 1], d.hucreler[i]));
    assert.ok(d.hucreler.every((h) => h.y + h.h <= d.atif.y), 'sayılar atfın üstünde');
    assert.ok(d.atif.y + d.atif.h <= d.bant.y, 'atıf bandın üstünde');
    assert.ok(tuvalIcinde(d.bant) && d.bant.x === 0 && d.bant.w === KART_W, 'bant kenardan kenara');
    assert.ok(d.bant.y + d.bant.h === KART_H, 'bant en altta');
  }
});

test('renkler düzeni: 5 kare eşit, kenar boşluğunda; adlar atfa girmez; bant kenardan kenara', () => {
  const d = renklerDuzeni(5);
  assert.equal(d.ornekler.length, 5);
  assert.ok(d.ornekler.every(icinde));
  for (let i = 1; i < 5; i++) assert.ok(d.ornekler[i].x >= d.ornekler[i - 1].x + d.ornekler[i - 1].w);
  assert.ok(d.bant.x === 0 && d.bant.w === KART_W);
  assert.ok(d.bant.y + d.bant.h <= d.ornekler[0].y, 'bant karelerin üstünde');
  assert.ok(d.adY + 2 * 36 + 6 + 26 <= d.atif.y, 'adlar ve sayılar atfın üstünde');
  assert.equal(renklerDuzeni(3).ornekler.length, 3);
});

test('ilk 5 düzeni: 1. büyük, diğerleri küçük 2x2; satırlar çakışmaz ve atfın üstündedir', () => {
  for (const n of [3, 4, 5]) {
    const d = top5Duzeni(n);
    assert.equal(d.satirlar.length, n);
    assert.equal(d.kucukler.length, n - 1);
    assert.ok(icinde(d.bir) && d.kucukler.every(icinde));
    assert.ok(Math.abs(d.bir.h / d.bir.w - 1.5) < 0.01 && d.kucukler.every((k) => Math.abs(k.h / k.w - 1.5) < 0.01), 'poster oranı 2:3');
    assert.ok(d.kucukler.every((k) => k.w < d.bir.w && !kesisir(k, d.bir)));
    for (let i = 1; i < d.kucukler.length; i++) assert.ok(!kesisir(d.kucukler[i - 1], d.kucukler[i]));
    const posterAlti = Math.max(d.bir.y + d.bir.h, ...d.kucukler.map((k) => k.y + k.h));
    assert.ok(d.satirlar[0].no.y - 64 > posterAlti, 'liste posterlerin altında');
    for (let i = 1; i < n; i++) assert.ok(d.satirlar[i].no.y - d.satirlar[i - 1].no.y >= 100);
    assert.ok(d.satirlar[n - 1].no.y + 20 <= d.atif.y, 'liste atfın üstünde');
    assert.ok(d.satirlar.every((s) => s.ad.enFazla > 300));
  }
});
