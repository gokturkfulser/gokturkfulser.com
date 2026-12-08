# finalcut/ — Final Cut (finalcut.gokturkfulser.com)

Kök [CLAUDE.md](../CLAUDE.md) bu klasör için de geçerlidir. Worker `gokturkfulser-finalcut` → finalcut.gokturkfulser.com. Kurulum: [DEPLOY.md](DEPLOY.md). Ürün adı **Final Cut** (iki dilde aynı); içeride servis/API adı `wrapped` kalır (`wrapped.gokturkfulser.com`, `services/wrapped`). Tasarım değerleri `site/DESIGN.md`. Eskiden `lab/apps/wrapped`'ti; lab `_redirects` ile 301'ler.

## Yapı

- Vite + TypeScript (vanilla), pnpm paketi `finalcut`. `src/` istemci, `worker/` Cloudflare Worker, `public/` statik (`_headers`, favicon, `404.html`, `yok.css`, `tmdb-logo.svg`).
- `wrangler.jsonc`: statik asset `./dist` + Worker (`worker/index.ts`). `run_worker_first` yalnızca sayfa yolları (`/`, `/tr`, `/tr/*`, `/u/*`, `/z/*`, `/import/*`); gerisi doğrudan statik. `not_found_handling: 404-page`.
- **Metinler tek sözlükte:** `src/metinler.ts` (en + tr). Sunucu metin üretmez (tek istisna: OG görselindeki etiketler, servisin kendi küçük sözlüğünde).
- `.env`/`.env.example`: yalnızca `VITE_` değişkenleri. `.env` gitignore'dadır, repoya girmez.

## Yollar (gerçek yollar, History API)

| Yol | Sayfa |
| --- | --- |
| `/`, `/tr/` | Form (kullanıcı adı + ZIP) |
| `/import/<id>` | İçe aktarma durumu |
| `/u/<kullanici>/<yil>` | Profil hikâyesi |
| `/z/<id>/<yil>` | ZIP snapshot hikâyesi (id: `[A-Za-z0-9_-]{8,64}`) |
| `…/ham` | Ham veri sayfası |

Türkçe karşılıkları `/tr/` önekiyle. Çözümleme `worker/rota.ts`'tedir ve istemci de aynısını kullanır (`src/yollar.ts`); tek kaynak. Saçma yol → gerçek **404** (`404.html`). Sondaki `/`, büyük/küçük harf vb. için `rotaCoz` `yonlendir` döner (301). Eski `#/…` hash adresleri istemcide yeni yola çevrilir (`eskiHashiCevir`).

**Slayt dizini: `?s=<n>`** (1 tabanlı, `history.replaceState`; slayt değişince geçmişe giriş eklenmez). Hash yerine sorgu seçildi: Worker/OG tarafında yol temiz kalır, paylaşılan link sorgusuz da geçerlidir, `?s` OG üretimini etkilemez. Dil düğmesi yol önekini değiştirir ve `?s`'yi korur.

## Worker (`worker/`)

- `index.ts`: sayfa yollarında ASSETS'ten HTML alır, `HTMLRewriter` ile `<head>`'e `og:title/description/image/url`, `twitter:card` enjekte eder (yalnızca URL'den; dil yoldan), başlıkları yazar. Kökte genel OG; `/u` ve `/z`'de `og:image` = servisin `/og/...png` ucu (`/tr/` → `?dil=tr`).
- `basliklar.ts`: `CSP` ve güvenlik başlıkları. **`_headers` Worker yanıtlarına uygulanmaz**, bu yüzden Worker kendi yazar; CSP dizesi `public/_headers`'ta da vardır, ikisinin eşitliğini `basliklar.test.ts` doğrular.
- CSP: sıkı (`default-src 'self'`, `style-src 'self'`, satır içi stil/betik yok) + `img-src`/`connect-src`'ta `https://wrapped.gokturkfulser.com`, `frame-ancestors 'none'`. Bu yüzden **`style` özniteliği kullanılmaz** (`src/dom.ts` `h()` reddeder; stil CSSOM ile ya da sınıfla).
- Servis CORS'u (`services/wrapped`): izinli origin `https://finalcut.gokturkfulser.com` (+ yerel dev); lab origin'i kaldırıldı.

## Servis ayarı ve ana sayfa

Ana sayfa açılışta `GET /config`'i okur (`src/ayar.ts`, `api.ts` `okuAyar`, 3 sn zaman aşımı). `scrape_enabled: false` ise kullanıcı adı sekmesi/formu hiç çizilmez, ZIP formu tek yoldur; yanıt okunamazsa ya da bozuksa güvenli varsayılan aynıdır (ZIP). ZIP sekmesinde export adımları ve `https://letterboxd.com/settings/data/` bağlantısı (yeni sekme) vardır. Servis kapalıyken `/imports/scrape` 503 `scrape_disabled` döner; metin `hata_scrape_disabled`.

## Paylaşım kartları

- `src/kartlar.ts` (canvas 2D) + `src/kart-duzen.ts` (saf, testli yerleşim) + `src/paylas.ts` (arayüz). Üç 1080×1920 PNG: Özet, Mozaik+renkler, Ödüller. Yazı tipi `FontFace` + `document.fonts.ready`; posterler `crossorigin="anonymous"` (servis CORS'lu), canvas kirlenmez (`toBlob` testli). Paylaşım: `navigator.canShare({files})` varsa Web Share, yoksa `a[download]` + Blob URL.
- Kart metinleri sayfa dilindedir (TMDB yasal notu İngilizce sabittir).

## Komutlar (kökten)

```powershell
pnpm finalcut:dev        # vite dev (servis için VITE_ ayarları .env'de)
pnpm finalcut:test       # node --test: src/*.test.ts worker/*.test.ts
pnpm finalcut:build      # test + tsc + vite build -> finalcut/dist
pnpm --filter finalcut exec wrangler dev                       # production build'i Worker ile (8787)
pnpm --filter finalcut exec wrangler deploy --dry-run
```

`wrangler dev` her `build`'den sonra **yeniden başlatılır** (eski hash'li dosyalar sunulur).

## Her görev sonunda

`pnpm finalcut:build` ve `wrangler deploy --dry-run` hatasız; sonra production build `wrangler dev` ile Playwright'ta: 2 dil × 390×844 ve 1440×900, tüm slaytlar, gerçek yollarda doğrudan açılış + yenileme, dil geçişi, saçma yolda 404, konsolda `securitypolicyviolation` yok. Wrapped servisi yerelde çalışmıyorsa `https://wrapped.gokturkfulser.com/**` `page.route` ile yerel servise yönlendirilir. Ekran görüntüleri `site/ekran-goruntuleri/finalcut/{en,tr}/<m|d>-<NN>-<anahtar>[-panel].png`, paylaşım kartları `…/paylasim/`.
Yapılacaklar: Git'e dokunulmaz (kök kural); kişisel veri, `.env`, poster cache repoya girmez; testlerde gerçek ağ yok; letterboxd.com'a istek atılmaz.
