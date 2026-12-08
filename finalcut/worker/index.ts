// Final Cut Worker'ı: gerçek sayfa yollarını index.html'e eşler, <head>'e Open Graph meta'larını enjekte eder,
// güvenlik başlıklarını yazar, bilinmeyen yolda gerçek 404 verir. Statik dosyalar (/assets/*, yazı tipleri) Worker'a
// uğramaz (wrangler.jsonc run_worker_first) ve public/_headers ile sunulur.
import { basliklariUygula } from './basliklar.ts';
import { metaKur } from './meta.ts';
import { EXPORT_HEDEF, rotaCoz } from './rota.ts';

export interface Env {
  ASSETS: Fetcher;
}

const HTML_ONBELLEK = 'public, max-age=300, must-revalidate';

async function bulunamadi(env: Env, url: URL): Promise<Response> {
  const sayfa = await env.ASSETS.fetch(new Request(new URL('/404.html', url)));
  const h = new Headers(sayfa.headers);
  h.set('Content-Type', 'text/html; charset=utf-8');
  basliklariUygula(h, 'no-store');
  return new Response(sayfa.body, { status: 404, headers: h });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const url = new URL(request.url);
    if (url.pathname === '/export' || url.pathname === '/export/') {
      const h = new Headers({ Location: EXPORT_HEDEF });
      basliklariUygula(h, 'no-store');
      return new Response(null, { status: 302, headers: h });
    }
    const sonuc = rotaCoz(url.pathname);
    if (sonuc.tip === 'yok') return bulunamadi(env, url);
    if (sonuc.tip === 'yonlendir') {
      return new Response(null, { status: 301, headers: { Location: sonuc.konum + url.search } });
    }

    const { rota } = sonuc;
    // Koşullu başlıksız temiz istek: 304 gövdesiz yanıtı HTMLRewriter'a gitmesin.
    const asset = await env.ASSETS.fetch(new Request(new URL(rota.dil === 'tr' ? '/tr/' : '/', url)));
    if (!asset.ok) return new Response('Service Unavailable', { status: 503 });

    const meta = metaKur(rota, url.origin);
    const yanit = new HTMLRewriter()
      .on('title', { element: (el) => void el.setInnerContent(meta.baslik) })
      .on('meta[name="description"]', { element: (el) => void el.setAttribute('content', meta.aciklama) })
      .on('head', { element: (el) => void el.append(`\n    ${meta.ek}\n  `, { html: true }) })
      .transform(asset);
    const h = new Headers(yanit.headers);
    h.set('Content-Type', 'text/html; charset=utf-8');
    h.delete('ETag');
    basliklariUygula(h, HTML_ONBELLEK);
    return new Response(yanit.body, { status: 200, headers: h });
  },
};
