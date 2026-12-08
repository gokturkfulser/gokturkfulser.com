// Yönetmen/oyuncu ağı: d3-force yerleşimi SENKRON hesaplanır (tick döngüsü, animasyon yok), sonuç
// statik SVG. Yalnızca d3-force modülü kullanılır. Her düğüm etiketlidir: etiket dört yönden boş
// olana konur; hiçbiri boş değilse en az bağlantılı düğüm düşer ve yerleşim yeniden hesaplanır.
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import type { Stats } from './api.ts';
import { s } from './dom.ts';

type Ag = NonNullable<Stats['ag']>;
type DugumVeri = Ag['nodes'][number];
type KenarVeri = Ag['edges'][number];
type Dugum = SimulationNodeDatum & { id: string; role: 'director' | 'actor'; films: number; r: number; vurgu: boolean; x: number; y: number };
type Kenar = SimulationLinkDatum<Dugum> & { films: number };
type Kutu = { x0: number; y0: number; x1: number; y1: number };
type Etiket = { id: string; metin: string; x: number; y: number; anchor: 'start' | 'end' | 'middle'; kutu: Kutu };

export const AG_G = 300;
export const AG_Y = 300;
const MARJ_X = 34;
const MARJ_Y = 22;
const TICK = 300;
const MIN_DUGUM = 5;
const HARF_G = 7.6; // 13,2 px etiket için ortalama karakter genişliği (320 px telefonda >= 12 px görünsün)
const ETIKET_Y = 14.5;

export type AgSonuc = { svg: SVGElement; nodes: DugumVeri[]; edges: KenarVeri[]; dropped: number };

function etiketMetni(ad: string, hepsi: string[]): string {
  const parca = ad.split(' ');
  const soyad = parca[parca.length - 1] ?? ad;
  const ayni = hepsi.filter((x) => x !== ad && (x.split(' ').slice(-1)[0] ?? x) === soyad);
  return ayni.length > 0 && parca.length > 1 ? `${Array.from(parca[0])[0]}. ${soyad}` : soyad;
}

const kesisir = (a: Kutu, b: Kutu): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

function yerlestir(nodes: DugumVeri[], edges: KenarVeri[], vurgular: Set<string>): { dugumler: Dugum[]; kenarlar: Kenar[]; olcek: number; ox: number; oy: number } {
  const dugumler: Dugum[] = nodes.map((n) => ({ id: n.id, role: n.role, films: n.films, r: 4 + Math.min(n.films, 6) * 1.4, vurgu: vurgular.has(n.id), x: 0, y: 0 }));
  const kenarlar: Kenar[] = edges.map((e) => ({ source: e.a, target: e.b, films: e.films }));
  const sim = forceSimulation(dugumler)
    .force('link', forceLink<Dugum, Kenar>(kenarlar).id((d) => d.id).distance(42).strength(0.45))
    .force('charge', forceManyBody().strength(-130))
    .force('collide', forceCollide<Dugum>((d) => d.r + 12))
    .force('x', forceX(0).strength(0.07))
    .force('y', forceY(0).strength(0.07))
    .stop();
  for (let i = 0; i < TICK; i++) sim.tick();
  const xs = dugumler.map((d) => d.x);
  const ys = dugumler.map((d) => d.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const olcek = Math.min((AG_G - 2 * MARJ_X) / Math.max(maxX - minX, 1), (AG_Y - 2 * MARJ_Y) / Math.max(maxY - minY, 1), 1.6);
  return { dugumler, kenarlar, olcek, ox: (AG_G - (maxX - minX) * olcek) / 2 - minX * olcek, oy: (AG_Y - (maxY - minY) * olcek) / 2 - minY * olcek };
}

/** Her düğüme dört yönden birinde boş yer bulur; bulunamayan düğümleri döndürür. */
function etiketle(dugumler: Dugum[], px: (d: Dugum) => number, py: (d: Dugum) => number): { etiketler: Etiket[]; basarisiz: Dugum[] } {
  const adlar = dugumler.map((d) => d.id);
  const rr = (d: Dugum): number => d.r + (d.vurgu ? 4 : 0);
  const daireler: Kutu[] = dugumler.map((d) => ({ x0: px(d) - rr(d) - 2, y0: py(d) - rr(d) - 2, x1: px(d) + rr(d) + 2, y1: py(d) + rr(d) + 2 }));
  const yerlesen: Etiket[] = [];
  const basarisiz: Dugum[] = [];
  const sirali = [...dugumler].sort((a, b) => Number(b.vurgu) - Number(a.vurgu) || b.films - a.films || a.id.localeCompare(b.id));
  for (const d of sirali) {
    const metin = etiketMetni(d.id, adlar);
    const w = metin.length * (d.vurgu ? HARF_G * 1.1 : HARF_G) + 2;
    const x = px(d);
    const y = py(d);
    const R = rr(d);
    const aday: Etiket[] = [
      { id: d.id, metin, x: x + R + 4, y: y + 4, anchor: 'start', kutu: { x0: x + R + 3, y0: y - ETIKET_Y / 2, x1: x + R + 3 + w, y1: y + ETIKET_Y / 2 } },
      { id: d.id, metin, x: x - R - 4, y: y + 4, anchor: 'end', kutu: { x0: x - R - 3 - w, y0: y - ETIKET_Y / 2, x1: x - R - 3, y1: y + ETIKET_Y / 2 } },
      { id: d.id, metin, x, y: y - R - 5, anchor: 'middle', kutu: { x0: x - w / 2, y0: y - R - 5 - ETIKET_Y + 2, x1: x + w / 2, y1: y - R - 3 } },
      { id: d.id, metin, x, y: y + R + 14, anchor: 'middle', kutu: { x0: x - w / 2, y0: y + R + 3, x1: x + w / 2, y1: y + R + 3 + ETIKET_Y } },
    ];
    const secilen = aday.find((e) => e.kutu.x0 >= 0 && e.kutu.x1 <= AG_G && e.kutu.y0 >= 0 && e.kutu.y1 <= AG_Y && !daireler.some((c) => kesisir(e.kutu, c)) && !yerlesen.some((o) => kesisir(e.kutu, o.kutu)));
    if (secilen) yerlesen.push(secilen);
    else basarisiz.push(d);
  }
  return { etiketler: yerlesen, basarisiz };
}

export function agGrafigi(ag: Ag, vurgular: Set<string>, etiket: string): AgSonuc {
  let nodes = ag.nodes;
  let edges = ag.edges;
  let duzen = yerlestir(nodes, edges, vurgular);
  let px = (d: Dugum): number => d.x * duzen.olcek + duzen.ox;
  let py = (d: Dugum): number => d.y * duzen.olcek + duzen.oy;
  let sonuc = etiketle(duzen.dugumler, px, py);
  while (sonuc.basarisiz.length > 0 && nodes.length > MIN_DUGUM) {
    // en az bağlantılı düğüm düşer (eşitlikte az filmli, sonra ad); kenarsız kalanlar da çıkar
    const derece = new Map<string, number>();
    for (const e of edges) {
      derece.set(e.a, (derece.get(e.a) ?? 0) + 1);
      derece.set(e.b, (derece.get(e.b) ?? 0) + 1);
    }
    const dusen = [...nodes].sort((a, b) => (derece.get(a.id) ?? 0) - (derece.get(b.id) ?? 0) || a.films - b.films || b.id.localeCompare(a.id))[0];
    edges = edges.filter((e) => e.a !== dusen.id && e.b !== dusen.id);
    const bagli = new Set(edges.flatMap((e) => [e.a, e.b]));
    nodes = nodes.filter((n) => n.id !== dusen.id && bagli.has(n.id));
    duzen = yerlestir(nodes, edges, vurgular);
    px = (d: Dugum): number => d.x * duzen.olcek + duzen.ox;
    py = (d: Dugum): number => d.y * duzen.olcek + duzen.oy;
    sonuc = etiketle(duzen.dugumler, px, py);
  }

  const kok = s('svg', { class: 'grafik ag', viewBox: `0 0 ${AG_G} ${AG_Y}`, role: 'img', 'aria-label': etiket, focusable: 'false' });
  for (const k of duzen.kenarlar) {
    const a = k.source as Dugum;
    const b = k.target as Dugum;
    kok.append(s('line', { class: 'ag-kenar', x1: px(a), y1: py(a), x2: px(b), y2: py(b), 'stroke-width': 0.8 + k.films * 0.9 }));
  }
  for (const d of duzen.dugumler) {
    if (d.vurgu) kok.append(s('circle', { class: 'ag-halka', cx: px(d), cy: py(d), r: d.r + 4 }));
    kok.append(s('circle', { class: d.role === 'director' ? 'ag-yonetmen' : 'ag-oyuncu', cx: px(d), cy: py(d), r: d.r }));
  }
  const vurguId = new Set(duzen.dugumler.filter((d) => d.vurgu).map((d) => d.id));
  for (const e of sonuc.etiketler) {
    kok.append(s('text', { class: vurguId.has(e.id) ? 'ag-etiket vurgu' : 'ag-etiket', x: e.x, y: e.y, 'text-anchor': e.anchor }, e.metin));
  }
  return { svg: kok, nodes, edges, dropped: ag.nodes.length - nodes.length };
}
