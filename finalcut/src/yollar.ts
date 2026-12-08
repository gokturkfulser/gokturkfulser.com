// İstemci yolları (History API). Yol kuralları Worker ile ortaktır (../worker/rota.ts); dil öneki /tr.
// Slayt indeksi `?s=<n>` sorgusudur (bkz. finalcut/CLAUDE.md "Slayt indeksi").
import { rotaCoz, type Rota } from '../worker/rota.ts';
import { DIL } from './metinler.ts';

export const ONEK = DIL === 'tr' ? '/tr' : '';

export interface KaynakYolu {
  tur: 'u' | 'z';
  anahtar: string;
}

export const importYolu = (id: string): string => `${ONEK}/import/${encodeURIComponent(id)}`;
export const storyYolu = (k: KaynakYolu, yil: number): string => `${ONEK}/${k.tur}/${encodeURIComponent(k.anahtar)}/${yil}`;
export const hamYolu = (k: KaynakYolu, yil: number): string => `${storyYolu(k, yil)}/ham`;

/** Ana sayfa yolu: İngilizce `/`, Türkçe `/tr/`. */
export const ana = (sekme?: 'zip'): string => `${DIL === 'tr' ? '/tr/' : '/'}${sekme ? '?sekme=zip' : ''}`;

export function mevcutRota(): Rota | null {
  const s = rotaCoz(location.pathname);
  if (s.tip === 'sayfa') return s.rota;
  if (s.tip === 'yonlendir') history.replaceState(null, '', s.konum + location.search);
  return s.tip === 'yonlendir' ? mevcutRota() : null;
}

let cizici: (() => void) | null = null;
export function yonlendiriciyiBagla(fn: () => void): void {
  cizici = fn;
}

/** Uygulama içi gezinti (pushState + yeniden çizim). */
export function git(yol: string, degistir = false): void {
  if (degistir) history.replaceState(null, '', yol);
  else history.pushState(null, '', yol);
  cizici?.();
}

/** Eski hash bağlantıları (#/z/<id>/2026/s/3, #/import/<id>) yeni yollara çevrilir (eski lab adreslerinden gelenler). */
export function eskiHashiCevir(): void {
  const m = /^#\/(.*)$/.exec(location.hash);
  if (!m) return;
  const [yol, sorgu = ''] = m[1].split('?');
  const p = yol.split('/').filter(Boolean);
  let hedef = ana();
  if (p[0] === 'import' && p[1]) hedef = `${ONEK}/import/${p[1]}`;
  else if ((p[0] === 'u' || p[0] === 'z') && p[1] && /^\d{4}$/.test(p[2] ?? '')) {
    hedef = `${ONEK}/${p[0]}/${p[1]}/${p[2]}`;
    if (p[3] === 'ham') hedef += '/ham';
    else if (p[3] === 's' && /^\d+$/.test(p[4] ?? '')) hedef += `?s=${p[4]}`;
  } else if (new URLSearchParams(sorgu).get('sekme') === 'zip') hedef = ana('zip');
  history.replaceState(null, '', hedef);
}

/** Aynı kaynak içi sol tık bağlantılarını History API ile yönlendirir (dil bağlantısı ve dış bağlantılar hariç). */
export function baglantilariYakala(): void {
  document.addEventListener('click', (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const a = (ev.target as Element | null)?.closest<HTMLAnchorElement>('a[href]');
    if (!a || a.target || a.hasAttribute('download') || a.hasAttribute('hreflang')) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin) return;
    ev.preventDefault();
    git(u.pathname + u.search);
  });
}
