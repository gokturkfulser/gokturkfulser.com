// Dünya haritası (d3-geo Natural Earth + world-atlas 110m). Renk sınıfla (h0–h4); style özniteliği yok.
// world-atlas kimlikleri ISO numeriktir; ulke-kodlari.ts alpha-2'ye çevirir.
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import atlas from 'world-atlas/countries-110m.json' with { type: 'json' };
import { s } from './dom.ts';
import { NUMERIK_ALFA2 } from './ulke-kodlari.ts';

const G = 240;
const Y = 124;

type Ozellik = { type: 'Feature'; id?: string | number; geometry: import('geojson').Geometry; properties: unknown };

let onbellek: { yol: string | null; alfa2: string }[] | null = null;

function ulkeYollari(): { yol: string | null; alfa2: string }[] {
  if (onbellek) return onbellek;
  const topo = atlas as unknown as { objects: { countries: unknown } };
  const koleksiyon = feature(topo as never, topo.objects.countries as never) as unknown as { features: Ozellik[] };
  const projeksiyon = geoNaturalEarth1().fitSize([G, Y], { type: 'Sphere' });
  const yol = geoPath(projeksiyon);
  onbellek = koleksiyon.features.map((f) => ({
    yol: yol(f as never),
    alfa2: NUMERIK_ALFA2[String(f.id ?? '').padStart(3, '0')] ?? '',
  }));
  return onbellek;
}

function seviye(n: number, max: number): number {
  if (n <= 0) return 0;
  if (max <= 1) return 4;
  return Math.min(4, 1 + Math.floor(((n - 1) / (max - 1)) * 3.999));
}

export function dunyaHaritasi(ulkeler: Record<string, number>, etiket: string): SVGElement {
  const max = Math.max(1, ...Object.values(ulkeler));
  const kok = s('svg', {
    class: 'grafik harita',
    viewBox: `0 0 ${G} ${Y}`,
    role: 'img',
    'aria-label': etiket,
    focusable: 'false',
  });
  for (const { yol, alfa2 } of ulkeYollari()) {
    if (!yol) continue;
    kok.append(s('path', { class: `ulke h${seviye(ulkeler[alfa2] ?? 0, max)}`, d: yol }));
  }
  return kok;
}
