import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';

const { window, document } = parseHTML('<!doctype html><html lang="en"><body></body></html>');
Object.assign(globalThis, { window, document, HTMLElement: window.HTMLElement, SVGElement: window.SVGElement, Element: window.Element });
(window as unknown as { matchMedia: unknown }).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
Object.defineProperty(globalThis, 'location', { value: { pathname: '/', search: '', href: 'https://finalcut.test/' }, configurable: true });
const { kisilerSlayt, POSTER_SERIT_MAX } = await import('./sahne-kisiler.ts');

const filmler = (n: number) => Array.from({ length: n }, (_, i) => ({ slug: `f${i}`, title: `Film ${i}`, year: 2000 + i, poster_id: 100 + i }));
const kisi = (ek = {}) => ({ name: 'Ayşe Örnek', films: 7, rated_films: 7, avg_rating: 4.25, film_refs: filmler(7), person_id: 55, has_portrait: true, ...ek });
const baglam = (kisiler: unknown) => ({ st: { year: 2026, kisiler } as never, tema: { zemin: '#14181c', on: '#fff', ikincil: '#99a', vurgu: '#40bcf4' }, palet: [], yol: '/z/x/2026' });

test('kişiler slaytı: portre servisten, poster şeridi en çok 5 + "+N", ikinci/üçüncüler satırda', () => {
  const s = kisilerSlayt(baglam({ yonetmen: kisi(), oyuncu: kisi({ name: 'Bora Deniz', person_id: 56 }), yonetmen_diger: [{ name: 'A B', films: 3, person_id: 1, has_portrait: true }, { name: 'C D', films: 2, person_id: null, has_portrait: false }], oyuncu_diger: [] }));
  const portreler = [...s.el.querySelectorAll('img.portre')];
  assert.ok(portreler.some((p) => (p.getAttribute('src') ?? '').endsWith('/people/55/w185.jpg')));
  const serit = s.el.querySelector('.kisi-serit')!;
  assert.equal(serit.querySelectorAll('img.poster').length, POSTER_SERIT_MAX);
  assert.equal(serit.querySelector('.kisi-fazla')?.textContent, '+2');
  assert.equal(s.el.querySelectorAll('.kisi-diger li').length, 2);
  assert.equal(s.el.querySelectorAll('.kisi-bolum').length, 2);
  // portresi olmayan kişi: baş harfli yuvarlak, görsel isteği yok
  const harfli = s.el.querySelector('.kisi-diger .portre-harf');
  assert.equal(harfli?.textContent, 'CD');
});

test('kişiler slaytı: portre yoksa (eski veri) baş harfler; tek bölüm yeter', () => {
  const s = kisilerSlayt(baglam({ yonetmen: null, oyuncu: kisi({ person_id: null, has_portrait: false, film_refs: filmler(3) }) }));
  assert.equal(s.el.querySelectorAll('.kisi-bolum').length, 1);
  assert.equal(s.el.querySelectorAll('img.portre').length, 0);
  assert.equal(s.el.querySelector('.kisi-portre')?.textContent, 'AÖ');
  assert.equal(s.el.querySelector('.kisi-fazla'), null);
});
