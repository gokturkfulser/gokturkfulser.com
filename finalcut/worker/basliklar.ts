// Güvenlik ve önbellek başlıkları. CSP'nin tek kaynağı burasıdır; public/_headers (statik dosyalar) aynı dizeyi
// taşır ve worker/basliklar.test.ts ikisinin aynı olduğunu doğrular. Gevşetme yalnızca servis adresi ve
// Cloudflare Web Analytics adresleridir (beacon harici betiktir; satır içi betik gerekmez).
export const SERVIS = 'https://wrapped.gokturkfulser.com';
export const ANALITIK_BETIK = 'https://static.cloudflareinsights.com';
export const ANALITIK_VERI = 'https://cloudflareinsights.com';

export const CSP =
  `default-src 'self'; script-src 'self' ${ANALITIK_BETIK}; style-src 'self'; ` +
  `img-src 'self' ${SERVIS}; font-src 'self'; connect-src 'self' ${SERVIS} ${ANALITIK_VERI}; ` +
  "base-uri 'self'; object-src 'none'; form-action 'none'; frame-ancestors 'none'";

export function basliklariUygula(h: Headers, onbellek: string): void {
  h.set('Content-Security-Policy', CSP);
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('Cache-Control', onbellek);
}
