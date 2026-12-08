import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';

// DOM ortamı (renkler slaytı DOM kurar; animasyon başlamadan doğal hâli = reduced-motion / animasyon sonu hâli)
const { window, document } = parseHTML('<!doctype html><html lang="en"><body></body></html>');
Object.assign(globalThis, { window, document, HTMLElement: window.HTMLElement, SVGElement: window.SVGElement, Element: window.Element });
(window as unknown as { matchMedia: unknown }).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
Object.defineProperty(globalThis, 'location', { value: { pathname: '/', search: '', href: 'https://finalcut.test/' }, configurable: true });

test('renkler slaytı son hâlde: spektrum şeritleri > 0, renk kelimesi ve adlandırılmış 5 renk var', async () => {
  const { renklerSlayt } = await import('./sahne-kapak.ts');
  const { temalariDagit } = await import('./tema.ts');
  const palet = ['#582e1c', '#e9d28b', '#165175', '#19335e', '#66542e'];
  const adlar = ['brown', 'straw', 'denim', 'navy', 'brown'];
  const filmler = Array.from({ length: 40 }, (_, i) => ({
    slug: `f${i}`,
    title: `Film ${i}`,
    year: 2020,
    poster_id: 1000 + i,
    color: `#${((i * 37 + 40) % 200 + 30).toString(16).padStart(2, '0')}${((i * 71 + 20) % 200 + 30).toString(16).padStart(2, '0')}${((i * 13 + 90) % 200 + 30).toString(16).padStart(2, '0')}`,
  }));
  const st = {
    year: 2026,
    yilin_paleti: { colors: palet.map((hex, i) => ({ hex, name: adlar[i], films: 20 - i })), voters: 50, gray_films: 2, without_color: 1 },
    poster_mozaik: { films: filmler },
  } as never;
  const tema = temalariDagit(palet, [{ tur: 'kullanici' }])[0];
  const s = renklerSlayt({ st, palet, tema, yol: '/z/x/2026' });
  assert.ok(s, 'slayt üretildi');
  const seritler = s.el.querySelectorAll('.renk-bant > *');
  assert.ok(seritler.length > 0, 'spektrum şeridi sayısı > 0');
  const kelime = s.el.querySelector('.renk-kelime');
  assert.ok(kelime && (kelime.textContent ?? '').trim().length > 1, 'renk kelimesi görünür metin');
  // doğal hâlde gizleyen satır içi opacity/visibility yok
  for (const e of [kelime, s.el.querySelector('.renk-bant')]) {
    const stil = (e as HTMLElement).getAttribute('style') ?? '';
    assert.ok(!/opacity\s*:\s*0|visibility\s*:\s*hidden/.test(stil), stil);
  }
  const ogeler = [...s.el.querySelectorAll('.renk-ad')].map((e) => e.textContent);
  assert.equal(ogeler.length, 5);
  assert.equal(new Set(ogeler).size, 5, `aynı ad tekrarlanmaz: ${ogeler.join(', ')}`);
});
