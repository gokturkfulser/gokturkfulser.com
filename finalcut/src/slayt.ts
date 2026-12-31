// Slayt tipleri ve ortak DOM parçaları (story'nin tamamı bunları kullanır). Metin yalnızca metinler.ts'ten;
// renk CSS değişkenleriyle (--zemin, --on, --ikincil, --vurgu) slayt kökünden gelir, style özniteliği yok.
import { h } from './dom.ts';
import type { Oynatici } from './hareket.ts';
import type { Stats } from './api.ts';
import type { Tema } from './tema.ts';
import { t } from './metinler.ts';

export type Slayt = {
  anahtar: string;
  el: HTMLElement;
  tema: Tema;
  /** Slayt her aktif olduğunda (reduced-motion dahil) çağrılır: iç durumu başa sar. */
  sifirla?: () => void;
  /** Animasyonlu giriş; reduced-motion'da hiç çağrılmaz (DOM zaten son hâldedir). */
  oynat?: (o: Oynatici) => void | Promise<void>;
  /** Slayt içi dokunuş: true dönerse dokunuş slayt tarafından tüketildi (ileri gitme). */
  dokun?: (o: Oynatici) => boolean;
};

export type Baglam = {
  st: Stats;
  tema: Tema;
  palet: string[];
  yol: string; // kaynak yolu (/u/x/2026), kapanıştaki bağlantılar için
  /** Dışa aktarım (PNG/video): kapanışta paylaşım ve bağlantı bloğu üretilmez. */
  disa?: boolean;
};

export const slaytKok = (anahtar: string, ...cocuklar: (Node | null | false)[]): HTMLElement =>
  h('section', { class: `s s-${anahtar}`, 'data-slayt': anahtar }, ...cocuklar);

/** İçerik sütunu: kenar boşlukları ve dikey yerleşim CSS'te. */
export const ic = (...cocuklar: (Node | null | false)[]): HTMLElement => h('div', { class: 's-ic' }, ...cocuklar);

const g = (el: HTMLElement): HTMLElement => {
  el.setAttribute('data-g', '');
  return el;
};

export const ara = (metin: string): HTMLElement => g(h('p', { class: 't-ara' }, metin));
export const baslik = (metin: string): HTMLElement => g(h('h2', { class: 't-baslik' }, metin));
export const metin = (m: string, ek = ''): HTMLElement => g(h('p', { class: `t-metin ${ek}`.trim() }, m));
export const sonra = (m: string): HTMLElement => g(h('p', { class: 't-baslik t-sonra' }, m));

/** Dev rakam: hane sayısına göre ölçeklenir (390 px'te 3 hane 180 px, 4 hane ~134 px). */
export function dev(deger: string): HTMLElement {
  const n = Array.from(deger).length;
  const sinif = deger.includes('%') ? 'dev-yuzde' : n <= 3 ? 'dev-3' : n === 4 ? 'dev-4' : n === 5 ? 'dev-5' : 'dev-6';
  return g(h('p', { class: `t-dev ${sinif}` }, deger));
}

/** Başlık kelimesi: uzunluğa göre küçülür (asla taşmaz). */
export function kelime(deger: string, ek = ''): HTMLElement {
  const n = Array.from(deger).length;
  const sinif = n <= 6 ? 'kelime-1' : n <= 8 ? 'kelime-2' : n <= 11 ? 'kelime-3' : 'kelime-4';
  return g(h('h2', { class: `t-kelime ${sinif} ${ek}`.trim() }, deger));
}

export const srMetin = (m: string): HTMLElement => h('span', { class: 'sr-only' }, m);

let bilgiNo = 0;

/** "i" düğmesi + açılır panel (button + aria-expanded). Panel slayt renklerini kullanır. */
export function dipnot(...metinler: string[]): HTMLElement {
  const id = `bilgi-${++bilgiNo}`;
  const panel = h('div', { class: 'bilgi-panel', id, role: 'note', hidden: '' }, ...metinler.map((m) => h('p', null, m)));
  const dugme = h(
    'button',
    { type: 'button', class: 'bilgi-dugme', 'aria-expanded': 'false', 'aria-controls': id, 'aria-label': t('bilgi_etiket') },
    'i',
  );
  dugme.addEventListener('click', () => {
    const acik = dugme.getAttribute('aria-expanded') === 'true';
    dugme.setAttribute('aria-expanded', String(!acik));
    dugme.setAttribute('aria-label', acik ? t('bilgi_etiket') : t('bilgi_kapat'));
    panel.hidden = acik;
  });
  return h('div', { class: 'bilgi' }, panel, dugme);
}

/** Varsayılan giriş: [data-g] öğeleri 40 ms aralıkla, 12 px aşağıdan yukarı + opacity. */
export const varsayilanGiris =
  (el: HTMLElement) =>
  (o: Oynatici): void => {
    o.girisSirali(el.querySelectorAll('[data-g]'));
  };

/** CSS değişkenini CSSOM ile yazar (style özniteliği değil). */
export function degisken(el: HTMLElement | SVGElement, ad: string, deger: string): void {
  el.style.setProperty(ad, deger);
}

/** Renk şeridi/örnek öğesi: arka plan CSSOM ile. */
export function renkKutusu(sinif: string, hex: string, etiket = 'i'): HTMLElement {
  const el = h(etiket as 'i', { class: sinif, 'aria-hidden': 'true' });
  el.style.backgroundColor = hex;
  return el;
}
