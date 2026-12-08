import { defineConfig, type Plugin } from 'vite';

// İki dil = iki HTML girişi (ortak bundle): index.html (en, /), tr/index.html (tr, /tr/). Gerçek yollar (History API);
// üretimde yol -> HTML eşlemesini Worker yapar (worker/index.ts). Dev sunucusunda aynı eşlemeyi bu eklenti yapar.
function yolEslemesi(): Plugin {
  return {
    name: 'finalcut-yol-eslemesi',
    configureServer(sunucu) {
      sunucu.middlewares.use((req, _res, next) => {
        const yol = (req.url ?? '/').split('?')[0];
        if (/^\/tr(\/|$)/.test(yol) && !/\.[a-z0-9]+$/i.test(yol)) req.url = '/tr/index.html';
        else if (/^\/(u|z|import)\//.test(yol)) req.url = '/index.html';
        next();
      });
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [yolEslemesi()],
  build: {
    outDir: 'dist',
    target: 'es2022',
    // data: URI üretme (sıkı CSP: img-src/font-src 'self').
    assetsInlineLimit: 0,
    rollupOptions: {
      input: { main: 'index.html', tr: 'tr/index.html' },
    },
  },
});
