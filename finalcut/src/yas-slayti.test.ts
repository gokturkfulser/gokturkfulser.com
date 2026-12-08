import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';

const { window, document } = parseHTML('<!doctype html><html lang="en"><body></body></html>');
Object.assign(globalThis, { window, document, HTMLElement: window.HTMLElement, SVGElement: window.SVGElement, Element: window.Element });
(window as unknown as { matchMedia: unknown }).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
Object.defineProperty(globalThis, 'location', { value: { pathname: '/', search: '', href: 'https://finalcut.test/' }, configurable: true });

const film = { slug: 'x', title: 'Eski Film', year: 1895, poster_id: 1 };
const taban = {
  median_age: 1.2,
  hypothetical_age: 30,
  recent_share: 0.65,
  decades: [
    { decade: 1890, count: 1 },
    { decade: 2020, count: 82 },
  ],
  oldest: { film, age: 130 },
  counted: 100,
  excluded: {},
};

for (const cerceve of ['guncel', 'yas'] as const) {
  test(`sinema yaşı (${cerceve} çerçeve): üst satır çerçeveye uygun, dev sayı taşmaz sınıfta`, async () => {
    const { yasSlayt } = await import('./slaytlar.ts');
    const { temalariDagit } = await import('./tema.ts');
    const palet = ['#582e1c', '#e9d28b', '#165175'];
    const st = { year: 2026, sinema_yasi: { ...taban, cerceve } } as never;
    const s = yasSlayt({ st, palet, tema: temalariDagit(palet, [{ tur: 'kullanici' }])[0], yol: '/z/x/2026' });
    const ara = s.el.querySelector('.t-ara')?.textContent ?? '';
    const dev = s.el.querySelector('.t-dev');
    assert.ok(dev);
    if (cerceve === 'guncel') {
      assert.ok(!/median/i.test(ara), `güncel çerçevede "median" olmamalı: ${ara}`);
      assert.match(ara, /fresh/i);
      assert.match(dev.textContent ?? '', /65/);
      assert.ok(dev.classList.contains('dev-yuzde'), 'yüzde için küçültülmüş dev sayı sınıfı');
    } else {
      assert.match(ara, /median/i);
      assert.ok(!dev.classList.contains('dev-yuzde'));
    }
  });
}
