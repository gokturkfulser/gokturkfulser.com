import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KART_H, KART_W, KENAR, metniSar, mozaikDuzeni, odulDuzeni, ozetDuzeni, sigan, type Kutu } from './kart-duzen.ts';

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

test('özet düzeni: hücreler kenar boşluğunda, posterle çakışmaz', () => {
  for (const afis of [true, false]) {
    for (const n of [1, 3, 6]) {
      const d = ozetDuzeni(n, afis);
      assert.equal(d.hucreler.length, n);
      assert.ok(d.hucreler.every(icinde));
      if (d.afis) {
        assert.ok(icinde(d.afis) && d.afisMetin && icinde(d.afisMetin));
        assert.ok(d.hucreler.every((h) => !kesisir(h, d.afis!)));
        assert.ok(!kesisir(d.afis, d.atif));
      }
      assert.ok(d.hucreler.every((h) => h.y + h.h <= d.atif.y));
      assert.ok(d.afis === null || Math.abs(d.afis.h / d.afis.w - 1.5) < 0.01); // poster oranı 2:3
    }
  }
});

test('mozaik düzeni: 20 ve 300 film için alana sığar, hücreler 2:3', () => {
  for (const n of [20, 122, 300]) {
    const d = mozaikDuzeni(n);
    assert.equal(d.hucreler.length, n);
    assert.ok(d.hucreler.every((h) => icinde(h) && Math.abs(h.h / h.w - 1.5) < 0.001));
    const alt = Math.max(...d.hucreler.map((h) => h.y + h.h));
    assert.ok(alt <= d.paletBaslik.y - 40, `${n}: palet çakışıyor`);
    assert.ok(d.palet.y + d.palet.h <= d.alanAdi.y);
    for (let i = 1; i < Math.min(n, 40); i++) assert.ok(!kesisir(d.hucreler[i - 1], d.hucreler[i]));
  }
});

test('ödül düzeni: 1-5 satır eşit yükseklik, alanda, birbirine değmez', () => {
  for (const n of [1, 3, 5]) {
    const d = odulDuzeni(n);
    assert.equal(d.satirlar.length, n);
    for (const s of d.satirlar) {
      assert.ok(icinde(s.satir) && icinde(s.afis) && icinde(s.metin));
      assert.ok(!kesisir(s.afis, s.metin));
      assert.ok(Math.abs(s.afis.h / s.afis.w - 1.5) < 0.02);
      assert.ok(s.satir.y + s.satir.h <= d.atif.y);
    }
    for (let i = 1; i < n; i++) assert.ok(d.satirlar[i].satir.y >= d.satirlar[i - 1].satir.y + d.satirlar[i - 1].satir.h - 0.01);
  }
});
