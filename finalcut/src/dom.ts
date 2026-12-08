// Küçük DOM yardımcıları: kullanıcıdan/Letterboxd'dan gelen metin yalnızca textContent ile yazılır.
// CSP (style-src 'self'): `style` özniteliği YASAK; dinamik değer için sınıf ya da CSSOM kullan.
type Cocuk = Node | string | null | false | undefined;

function ozellikYaz(el: Element, ozellik: Record<string, string | number> | null): void {
  for (const [k, v] of Object.entries(ozellik ?? {})) {
    if (k.toLowerCase() === 'style') throw new Error("style özniteliği CSP'ye aykırı");
    el.setAttribute(k, String(v));
  }
}

function cocukEkle(el: Element, cocuklar: Cocuk[]): void {
  for (const c of cocuklar) {
    if (c === null || c === false || c === undefined) continue;
    el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  }
}

export function h<K extends keyof HTMLElementTagNameMap>(
  etiket: K,
  ozellik: Record<string, string | number> | null = null,
  ...cocuklar: Cocuk[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(etiket);
  ozellikYaz(el, ozellik);
  cocukEkle(el, cocuklar);
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function s(
  etiket: string,
  ozellik: Record<string, string | number> | null = null,
  ...cocuklar: Cocuk[]
): SVGElement {
  const el = document.createElementNS(SVG_NS, etiket) as SVGElement;
  ozellikYaz(el, ozellik);
  cocukEkle(el, cocuklar);
  return el;
}
