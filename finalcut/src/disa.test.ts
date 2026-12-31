import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import type { Stats } from './api.ts';

const { window, document } = parseHTML('<!doctype html><html lang="en"><body></body></html>');
Object.assign(globalThis, { window, document, HTMLElement: window.HTMLElement, SVGElement: window.SVGElement, Element: window.Element });
(window as unknown as { matchMedia: unknown }).matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
const { SanalOynatici } = await import('./disa-saat.ts');
const { sayfaListesi } = await import('./disa-ad.ts');

/** WAAPI taklidi: yalnızca sanal saatin kullandığı yüzey. */
function oge(sure: number): { el: Element; anim: { currentTime: number; durum: string } } {
  const anim = {
    currentTime: -1,
    durum: 'yeni',
    finished: new Promise(() => undefined),
    effect: { getComputedTiming: () => ({ endTime: sure }) },
    pause() { this.durum = 'durdu'; },
    finish() { this.durum = 'bitti'; },
    cancel() { this.durum = 'iptal'; },
  };
  return { el: { animate: () => anim } as unknown as Element, anim };
}

test('sanal saat: oyna -> bekle -> oyna zinciri gerçek zaman olmadan, reduced-motion açıkken de ilerler', async () => {
  const o = new SanalOynatici();
  const a = oge(100);
  const b = oge(50);
  const iz: string[] = [];
  o.baslat(async (x) => {
    if (await x.oyna(a.el, [])) iz.push('a');
    if (await x.bekle(40)) iz.push('bekle');
    if (await x.oyna(b.el, [])) iz.push('b');
  });
  await o.durul();
  assert.equal(a.anim.durum, 'durdu');
  await o.ilerlet(60);
  assert.equal(a.anim.currentTime, 60);
  assert.deepEqual(iz, []);
  await o.ilerlet(40);
  assert.equal(a.anim.durum, 'bitti');
  assert.deepEqual(iz, ['a']);
  await o.ilerlet(40);
  await o.ilerlet(50);
  assert.deepEqual(iz, ['a', 'bekle', 'b']);
  assert.equal(o.calisiyor(), false);
});

test('sanal saat: gerçek dış iş sürerken durul bekler', async () => {
  const o = new SanalOynatici();
  let bitti = false;
  o.baslat(async (x) => {
    await x.disIs(new Promise((coz) => setTimeout(coz, 30)));
    bitti = true;
  });
  await o.durul();
  assert.equal(bitti, true);
});

test('sanal saat: ilerleme son değere varır; iptal betiği keser ve doğal hâle döner', async () => {
  const o = new SanalOynatici();
  const t: number[] = [];
  o.baslat((x) => void x.ilerleme(100, (v) => t.push(v)));
  await o.durul();
  await o.ilerlet(50);
  await o.ilerlet(50);
  assert.deepEqual(t, [0.5, 1]);
  const a = oge(100);
  let sonuc: boolean | null = null;
  let son = false;
  o.baslat(async (x) => {
    x.son(() => (son = true));
    sonuc = await x.oyna(a.el, []);
  });
  await o.durul();
  o.iptal();
  await o.durul();
  assert.equal(a.anim.durum, 'iptal');
  assert.equal(sonuc, false);
  assert.equal(son, true);
});

test('sayfaListesi: her ödül ayrı sayfa, adlar sıralı', () => {
  const film = { slug: 'a', title: 'A', year: 2000 };
  const od = { film, rating: 4, liked: false, runtime: 90, release_date: null, vote_average: 5, diff: 1 };
  const st = { year: 2026, oduller: { yilin_filmi: od, hayal_kirikligi: null, en_uzun_yolculuk: od, en_kisa: null, en_eski: null } } as unknown as Stats;
  assert.deepEqual(
    sayfaListesi(['kapak', 'oduller', 'jenerik'], st).map((s) => s.dosya),
    ['final-cut-2026-01-kapak.png', 'final-cut-2026-02-oduller-1.png', 'final-cut-2026-02-oduller-2.png', 'final-cut-2026-03-jenerik.png'],
  );
});
