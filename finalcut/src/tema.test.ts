import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUYUK_ESIK, KUCUK_ESIK, ORNEK_PALET, SABIT, acikligiKaydir, buyukMetinRengi, hexHsl, hslHex, kontrast, onPlanSec, seriVurgusu, temaKur, temalariDagit } from './tema.ts';

test('kontrast: siyah-beyaz 21, aynı renk 1', () => {
  assert.equal(Math.round(kontrast('#000000', '#ffffff')), 21);
  assert.equal(kontrast('#336699', '#336699'), 1);
});

test('hsl gidiş-dönüş', () => {
  for (const c of ['#b4532a', '#e0a73a', '#2a4f6e', '#808080']) {
    const [h, s, l] = hexHsl(c);
    const geri = hslHex(h, s, l);
    assert.ok(kontrast(c, geri) < 1.02, `${c} -> ${geri}`);
  }
});

test('onPlanSec: paletten en yüksek kontrastlı renk', () => {
  const palet = ['#101820', '#d0c8b8', '#808080'];
  assert.equal(onPlanSec('#101820', palet), '#d0c8b8');
});

test('onPlanSec: palet yetmezse açıklık kaydırılır, renk kimliği (ton) korunur', () => {
  const zemin = '#8a8a8a';
  const palet = ['#8a8a8a', '#8c6a6a'];
  const on = onPlanSec(zemin, palet);
  assert.ok(kontrast(on, zemin) >= KUCUK_ESIK);
  const [h0] = hexHsl('#8c6a6a');
  const [h1] = hexHsl(on);
  if (on !== '#f6f3ec' && on !== '#141210') assert.ok(Math.abs(h0 - h1) < 12, `ton ${h0} -> ${h1}`);
});

test('onPlanSec: hiçbiri yetmezse krem ya da mürekkep', () => {
  const on = onPlanSec('#808080', ['#808080']);
  assert.ok(on === '#f6f3ec' || on === '#141210');
  assert.ok(kontrast(on, '#808080') >= 3);
});

test('acikligiKaydir: ulaşılamazsa null', () => {
  assert.equal(acikligiKaydir('#808080', '#808080', 21), null);
});

test('temaKur: ön plan >= 4.5, ikincil >= 4.5, vurgu >= 3 ya da ön plan', () => {
  for (const zemin of ORNEK_PALET) {
    const t = temaKur(zemin, ORNEK_PALET);
    assert.ok(kontrast(t.on, zemin) >= KUCUK_ESIK, `${zemin} on ${t.on}`);
    assert.ok(kontrast(t.ikincil, zemin) >= KUCUK_ESIK, `${zemin} ikincil ${t.ikincil}`);
    assert.ok(kontrast(t.vurgu, zemin) >= BUYUK_ESIK, `${zemin} vurgu ${t.vurgu}`);
  }
});

test('buyukMetinRengi: >= 3', () => {
  const r = buyukMetinRengi('#7a3d5c', '#6f3a55', ORNEK_PALET);
  assert.ok(kontrast(r, '#7a3d5c') >= BUYUK_ESIK);
});

test('temalariDagit: ardışık slaytlar aynı zemini almaz (3+ renkli palet)', () => {
  for (const palet of [ORNEK_PALET, ORNEK_PALET.slice(0, 3), ['#111111', '#eeeeee', '#884422']]) {
    const istek = Array.from({ length: 18 }, (_, i) =>
      i % 5 === 3 ? ({ tur: 'sabit', ad: (['night', 'velvet', 'riso'] as const)[i % 3], surum: i } as const) : ({ tur: 'kullanici' } as const),
    );
    const temalar = temalariDagit(palet, istek);
    for (let i = 1; i < temalar.length; i++) assert.notEqual(temalar[i].zemin, temalar[i - 1].zemin, `slayt ${i}`);
    for (const t of temalar) assert.ok(kontrast(t.on, t.zemin) >= KUCUK_ESIK, `${t.zemin}`);
  }
});

test('temalariDagit: açık zemin indeksi (renkler slaytı) ve palet yoksa örnek palet', () => {
  const t = temalariDagit([], [{ tur: 'kullanici' }, { tur: 'kullanici', zemin: 1 }]);
  assert.equal(t[1].zemin, ORNEK_PALET[1]);
});

test('temalariDagit: 16 slaytta en az 8 farklı zemin; aynı zemin en az 4 slayt arayla (yakın toprak tonlu palet dahil)', () => {
  const sabit = (ad: 'night' | 'velvet' | 'riso', surum: number) => ({ tur: 'sabit', ad, surum }) as const;
  const k = { tur: 'kullanici' } as const;
  const istek = [k, { tur: 'kullanici', zemin: 1 } as const, k, k, k, k, k, k, k, sabit('riso', 0), sabit('riso', 1), sabit('night', 0), sabit('night', 1), k, sabit('velvet', 0), sabit('velvet', 1)];
  for (const palet of [ORNEK_PALET, ['#a3401f', '#d9b45a', '#3f6f86', '#1c2a44', '#6b7a3a'], ['#8a5a3c', '#a06a44', '#7c5236', '#9a7050', '#6e4a30']]) {
    const temalar = temalariDagit(palet, istek);
    const z = temalar.map((t) => t.zemin);
    assert.ok(new Set(z).size >= 8, `${palet[0]}: ${new Set(z).size} zemin`);
    for (let i = 0; i < z.length; i++) for (let j = i + 1; j < Math.min(z.length, i + 4); j++) assert.notEqual(z[i], z[j], `${palet[0]} ${i}-${j}`);
    for (const t of temalar) assert.ok(kontrast(t.on, t.zemin) >= KUCUK_ESIK, `${t.zemin}`);
  }
});

test('sabit temalar: ön plan >= 4.5, vurgu >= 3', () => {
  for (const set of Object.values(SABIT)) {
    for (const t of set) {
      assert.ok(kontrast(t.on, t.zemin) >= KUCUK_ESIK, `${t.zemin} on`);
      assert.ok(kontrast(t.ikincil, t.zemin) >= KUCUK_ESIK, `${t.zemin} ikincil`);
      assert.ok(kontrast(t.vurgu, t.zemin) >= BUYUK_ESIK, `${t.zemin} vurgu`);
    }
  }
});

test('seriVurgusu: zeminle >= 3:1 ve ön plan renginden farklı (gerçek ve örnek paletler)', () => {
  for (const palet of [ORNEK_PALET, ['#582e1c', '#e9d28b', '#165175', '#19335e', '#66542e']]) {
    for (const zemin of [...palet, '#ffffff', '#000000']) {
      const tema = temaKur(zemin, palet);
      const v = seriVurgusu(tema, palet);
      assert.ok(kontrast(v, tema.zemin) >= BUYUK_ESIK, `${zemin} -> ${v}`);
      assert.notEqual(v, tema.on);
    }
  }
});
