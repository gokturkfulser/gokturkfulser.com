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
- CSP: sıkı (`default-src 'self'`, `style-src 'self'`, satır içi stil/betik yok) + `img-src`/`connect-src`'ta `https://wrapped.gokturkfulser.com`, `frame-ancestors 'none'`. Cloudflare Web Analytics ("Automatic setup", beacon'ı Cloudflare ekler) için bilerek yalnızca `script-src` `https://static.cloudflareinsights.com` ve `connect-src` `https://cloudflareinsights.com` eklendi (beacon harici betiktir, `unsafe-inline` yok); `basliklar.test.ts` başka harici adres olmadığını doğrular. Ana sayfadaki "Your data" bölümü ölçümü tek satırla belirtir (`lp_veri_olcum`). Bu yüzden **`style` özniteliği kullanılmaz** (`src/dom.ts` `h()` reddeder; stil CSSOM ile ya da sınıfla).
- Servis CORS'u (`services/wrapped`): izinli origin `https://finalcut.gokturkfulser.com` (+ yerel dev); lab origin'i kaldırıldı.

## Telefonda export rehberi ve `/export`

Letterboxd uygulaması kuruluysa `letterboxd.com/settings/data/` bağlantısı uygulamayı açar ve uygulamada export yoktur. Bu yüzden `mobilMi()` (`pointer: coarse` + `max-width: 820px`, `src/ana.ts`) doğruysa ZIP bölümünde bağlantı yerine 3 adımlı rehber (`exportRehberi()`) çizilir: bağlantıyı kopyala (`navigator.clipboard`; desteklenmezse URL seçilebilir metin olarak çıkar), Safari/Chrome'da yapıştır, ZIP'i yükle. Masaüstünde eski bağlantı kalır. Rehberdeki ikincil bağlantı Worker'ın `/export` ucuna gider: 302 → `EXPORT_HEDEF` (`worker/rota.ts`'te; **Worker modülü işleyici dışında adlandırılmış export edemez**, workerd çöker, yalnız `wrangler dev` yakalar), CSP/güvenlik başlıklarıyla, `no-store`. `/export` ve `/export/` `run_worker_first` listesindedir. Form durumu (kullanıcı adı, yıl, açık/kapalı) uygulamadan dönüşte kaybolmasın diye `sessionStorage` `finalcut-form` anahtarında tutulur.

## Servis ayarı ve ana sayfa

Ana sayfa açılışta `GET /config`'i okur (`src/ayar.ts`, `api.ts` `okuAyar`, 3 sn zaman aşımı). `scrape_enabled: false` ise kullanıcı adı sekmesi/formu hiç çizilmez, ZIP formu tek yoldur; yanıt okunamazsa ya da bozuksa güvenli varsayılan aynıdır (ZIP). ZIP sekmesinde export adımları ve `https://letterboxd.com/settings/data/` bağlantısı (yeni sekme) vardır. Servis kapalıyken `/imports/scrape` 503 `scrape_disabled` döner; metin `hata_scrape_disabled`.

**Kullanım sayacı:** `/config` yanıtındaki `usage` (`stories`: kalıcı `import_daily`; `films`: yalnızca `USAGE_YEAR`'da (2026) izlenen günlük kayıtları, `service_state` `films_watched_<yıl>`; açılışta eldeki kayıtlardan başlar, silmeyle düşmez) doluysa ana sayfada iki sayı çizilir. Servis, başarılı import sayısı `USAGE_MIN_IMPORTS`'u (50) aşana dek `null` döner. Sayı import sayısıdır, tekil kişi değil; metin "kişi" demez.

## Görsel dil ("Your Colours", Faz 6)

- **Yazı tipi:** Bricolage Grotesque (OFL, değişken opsz+wght, `@fontsource-variable/bricolage-grotesque`, latin + latin-ext). Cormorant/Hanken finalcut'tan tamamen çıktı; paylaşım kartı canvas'ı da (`kartlar.ts`) aynı Bricolage'ı `FontFace` ile (değişken wght dosyası, `?url`) yükler.
- **Ölçek (390 px):** dev sayı 180px/800, ls −0.06em, lh .85; başlık sözcüğü 76px/800; slayt başlığı 34–44px; giriş cümlesi 18px/600; gövde 15–17px; en küçük 13px. Boyutlar container-query birimleriyle (`cqw`/`cqh`; `.kart-9-16` `container-type:size`).
- **Açılış:** krem `#f6f3ec`, mürekkep `#141210`, ikincil `#4a453d`, hap düğme, 5 renkli yavaş kayan bant (reduced-motion'da sabit).
- **Tema (`src/tema.ts`, saf, testli):** story slaytının zemini kullanıcının `yilin_paleti` renklerinden biri; ön plan paletteki en yüksek kontrastlı renk. Kontrast: küçük metin ≥ 4.5:1, ≥ 24 px metin ≥ 3:1; olmazsa HSL açıklığı kaydırılır, olmazsa `#f6f3ec`/`#141210`. Kullanıcı zemin havuzu `zeminHavuzu`: her palet rengi + aynı tonun açık (L .80) ve koyu (L .22) türevleri; ardışık slaytlar aynı/yakın zemini almaz, aynı zemin en az 4 slayt arayla (16 slaytta ≥ 8 farklı zemin; testli). Sabit setler: **night** (`#14181c` / `#fff` / `#99aabb` / `#40bcf4`; 2. varyant `#1d262f`, vurgu `#00e054`, ardışık night slaytlar ayrışsın diye), **velvet** (`#1d0f12` ya da `#7a1f2b` / `#f5e6d3` / `#e8b04a`), **riso** (`#ff5c8a` ya da `#2f4bdb`; pembe varyantta vurgu sarı `#ffd23f` 3:1'i geçmediği için `#1b1b3a`). Renkler CSS değişkeni (`--zemin --on --ikincil --vurgu`), CSSOM ile yazılır.
- **Takvim serisi:** en uzun serinin günleri vurgu renginde, hafif büyük hücrelerle (`.seri-hucre`) işaretlenir; çizgi yok. **Kapanış:** başlık, özet, "Share your year" (segment kontrol: Summary/Colours/Top 5, büyük önizleme, tek Share düğmesi, altta Start over / See the raw data bağlantıları). **404:** `public/yok.css` açılış renkleri (yazı tipi hash'li olduğundan sistem yazı tipi yığını). Favoriler `FAVORI_MIN_PUAN = 3.5` (servis).
- **Renk adı:** aynı ada düşen paletteki renkler "açık/koyu" ile ayrılır (`paletAdlari`). Sunucu anahtar döner (51 anahtar, `rust`, `straw`, `harbour`…), arayüz `metinler.ts` → `RENK_ADLARI` ile çevirir.
- **Slayt sırası (17):** kapak, renkler, süre, takvim, en yoğun hafta, maraton, mevsimsellik, sinema yaşı, kısa filmler, obscurity (riso), hot take (riso), ülkeler (night), kişiler (night), o yıl çıkanlardan ilk 10 (`sahne-cikanlar.ts`, servis `yil_cikanlar`; en az 5 puanlı film; ondan bire geri sayım), favoriler (çıkış yılına bakmaz, poster avı yalnızca burada), ödüller (velvet), jenerik+kapanış (velvet). Ağ (network) slaytı ve servisteki ağ verisi kaldırıldı. Verisi olmayan slayt atlanır. Slayt tanımları `slaytlar.ts` `TANIMLAR`; sahneler `sahne-*.ts`.
- **Hareket (`hareket.ts`):** DOM her zaman SON hâlde; WAAPI ona doğru oynar (`fill:'backwards'`). `Oynatici`: `baslat/oyna/bekle/ilerleme/sayac/girisSirali/son/calisiyor/bitir/iptal`. İlk dokunuş animasyonu bitirir, ikincisi ilerler (`ileri()`); ödüller `dokun` ile her dokunuşta bir sonraki ödülü açar. `prefers-reduced-motion`'da sahne hiç başlamaz. Yalnızca transform/opacity (+ rAF sayaçları); `style` özniteliği yok. Sekme gizlenince durur; düşük donanımda (`hardwareConcurrency ≤ 4` ya da ilk kare > 32 ms) sadeleşir. Süreler 1,2–3 sn; poster avı (`TEMPO`) ≈ 11 sn. `await o.oyna/bekle` sonucu kontrol edilir (false → dön).
- **Kişiler (`sahne-kisiler.ts`):** "Yılın yönetmeni" / "Yılın oyuncusu" iki bölüm: yuvarlak portre (`portreUrl(person_id)` = servisin `/people/<id>/w185.jpg`'ı; `has_portrait` değilse ya da yüklenemezse baş harfli yuvarlak), ad, "N films · ort. puan", o yıl izlenen filmlerinin poster şeridi (en çok 5, fazlası "+N"), kısa başlık listesi; altında 2.–3. kişiler (`yonetmen_diger/oyuncu_diger`). Story kartı her zaman 9:16 olduğu için bölümler alt alta; `@container (min-width: 640px)` yan yana kuralı ileride geniş kap için hazır. Kısa ekranda (≤700 px kap yüksekliği) başlık listesi gizlenir.
- **Ödüller (`odullerSlayt`):** velvet, her ödül tam ekran sahne (üstte "And the award goes to…", ortada ekran yüksekliğinin %45'i poster, dev ödül adı, film adı, 1/5 noktaları); iki yandan kayan velvet perdeler (`.perde-sol/sag`, açık hâl CSS'te ekran dışı = doğal hâl). Her dokunuş perdeyi kapatıp sonraki sahneyi açar; sonuncudan sonra slayt geçer. Zarf kalktı.
- **Favoriler avı (`sahne-favoriler.ts`):** av örtüsü TÜM slaytı kaplar; sabitler `TEMPO` (toplam ≈ 11 sn, dokununca son hâle atlar). Önce görseller `decode()` ile hazırlanır. **Hata dersi:** av örtüsü kürsüyü de kapattığı için kürsüye inen poster örtünün altında kalıp "kayboluyordu"; uçan kopya artık kürsü konumunda KALIR, örtü solarken gerçek yuvalarla çapraz geçiş olur. Uçan kopya örtünün içine eklenir (aynı katman).
- **Spektrum:** poster baskın renkleri tonda sıralı dikey şeritler (griler sona), kenardan kenara, 250 px (`--bant: min(250px, 34cqh)`).
- **İçe aktarma:** ZIP yolunda Letterboxd'a istek yok (`ZIP_LETTERBOXD_RESOLVE=false`); istenen yıl önce (`ready_year`, `background_progress`); hikâye `ready_year` ile açılabilir. Arka plan ilerlemesini story'de izleme yok (yalnızca içe aktarma ekranında).

## Verin (gizlilik) ve hata kodu `busy`

Ana sayfada iki dilli "Your data / Verin" bölümü (`lp_veri_*`, `.lp-veri`): ne saklanır (yorum METNİ değil), 120 gün sonra otomatik silinir (servis `SNAPSHOT_RETENTION_DAYS`; metindeki sayı onunla birlikte güncellenir), link bilen herkes görür, nasıl silinir. Kapanış slaytında silme anahtarı o tarayıcıdaysa (`tokenOku`) "Delete my data" bağlantısı ham veri sayfasına (silme düğmesi orada) götürür. ZIP kuyruğu doluysa servis 503 `busy` döner; `hata_busy` iki dilde "birkaç dakika sonra dene".

## Paylaşım kartları

- `src/kartlar.ts` (canvas 2D) + `src/kart-duzen.ts` (saf, testli yerleşim) + `src/paylas.ts` (arayüz). Üç 1080×1920 PNG, story dilinde (tam ekran palet zemini, Bricolage, kart/kenarlık yok; temalar `tema.ts`'in aynı fonksiyonlarıyla): **Summary** (ad + yıl, 2×2 dev sayı, altta spektrum), **Colours** (baskın renk kelimesi o renkte + büyük spektrum + 5 adlı renk; zemin 5 renkten biri olamaz: `renklerTemasi`), **Top 5** (1. büyük + 4 küçük poster, liste). Yazı tipi `FontFace` + `document.fonts.ready`; posterler `crossorigin="anonymous"` (servis CORS'lu), canvas kirlenmez (`toBlob` testli). Paylaşım: `navigator.canShare({files})` varsa Web Share, yoksa `a[download]` + Blob URL.
- Kart metinleri sayfa dilindedir (TMDB yasal notu İngilizce sabittir).

## Sayfaları ve videoyu indirme (dışa aktarım)

Kapanıştaki "Slides & video" düğmesi (`indir.ts`) paneli açar; panel, çizici ve kodlayıcı **dinamik** yüklenir (`indir-panel.ts`). Her slayt 1080x1920 PNG (ödüllerde her ödül ayrı), hepsi tek ZIP, hikâyenin tamamı sessiz MP4 (H.264, 30 fps, ~95 sn). Her şey istemcide üretilir; CSP değişmedi.

- **Sahne (`disa-sahne.ts`):** `slaytlariUret(st, yol, true)` ile ekrandakinden ayrı slaytlar, ekran dışında 486x864 CSS px (`.kart-9-16.disa`). `Baglam.disa` kapanışta paylaşım bloğunu kaldırır. Üstte imza (`.disa-imza`). Posterler daha büyük boyuta (w185; ödül ve 1. favori w500) yükseltilir, gelmezse eldeki kalır. İmzaya ya da kenara taşan içerik `sigdir` ile küçültülür.
- **Çizici (`cizici.ts`, saf hesaplar `cizici-saf.ts`):** DOM'u ölçüp canvas'a çizer; foreignObject/html-to-image yok (CSP + Safari). **Yalnızca story'de geçen CSS'i bilir:** slayta yeni bir CSS özelliği (gradient, filter, clip-path, blend, pseudo-element, yeni SVG öğesi) eklenirse çiziciye de eklenir ve PNG gözle karşılaştırılır. `::before/::after` çizilmez.
- **Sanal saat (`disa-saat.ts`):** `SanalOynatici` slaytların aynı `oynat`/`dokun` betiklerini gerçek zaman olmadan ilerletir. Betiklerde `setTimeout`/rAF/`performance.now` kullanılmaz; görsel çözme gibi gerçek beklemeler `o.disIs(...)` ile sarılır.
- **Video (`disa-video.ts`):** mediabunny (MPL-2.0) + WebCodecs. Okuma süreleri `BEKLE*` sabitlerinde. H.264 kodlayamayan tarayıcıda (ör. Android Firefox) düğme yerine not çıkar.
- **Kaydetme (`kaydet.ts`):** iOS'ta paylaşım sayfası (Fotoğraflar'a kaydetmenin yolu), diğerlerinde `a[download]`. `navigator.share` taze dokunuş ister: video bitince ayrı "kaydet" düğmesi çıkar. ZIP için fflate'in yalnızca **senkron** API'si (asenkron olan blob worker açar, CSP engeller).
- **Uygulama içi tarayıcı (`uygulama-ici.ts`):** Instagram, X vb. içinde Blob indirme sessizce engellenir; UA'dan tanınınca kapanışta ve panelde "Safari/Chrome'da aç" notu + bağlantıyı kopyala çıkar. İndirmenin bittiği bilinemez: metin "kaydedildi" demez.
- **Eski sekme:** deploy'dan önce açılmış sayfada panel dosyası 404 olur (eski parmak izli dosyalar silinir); `indir.ts` sayfayı bir kez yeniler ve paneli kendiliğinden açar. Yeni dinamik import'larda da aynı durum düşünülmelidir.
- Yeni slayt eklenince `metinler.ts`'e `sayfa_<anahtar>` (en + tr) eklenir.

## Komutlar (kökten)

```powershell
pnpm finalcut:dev        # vite dev (servis için VITE_ ayarları .env'de)
pnpm finalcut:test       # node --experimental-transform-types --test: src/*.test.ts worker/*.test.ts (DOM'lu testler linkedom ile)
pnpm finalcut:build      # test + tsc + vite build -> finalcut/dist
pnpm --filter finalcut exec wrangler dev                       # production build'i Worker ile (8787)
pnpm --filter finalcut exec wrangler deploy --dry-run
```

`wrangler dev` her `build`'den sonra **yeniden başlatılır** (eski hash'li dosyalar sunulur).

## Her görev sonunda

`pnpm finalcut:build` ve `wrangler deploy --dry-run` hatasız; sonra production build `wrangler dev` ile Playwright'ta: 2 dil × 390×844 ve 1440×900, tüm slaytlar, gerçek yollarda doğrudan açılış + yenileme, dil geçişi, saçma yolda 404, konsolda `securitypolicyviolation` yok. Wrapped servisi yerelde çalışmıyorsa `https://wrapped.gokturkfulser.com/**` `page.route` ile yerel servise yönlendirilir. Ekran görüntüleri `site/ekran-goruntuleri/finalcut/{en,tr}/<m|d>-<NN>-<anahtar>[-panel].png`, paylaşım kartları `…/paylasim/`.
Yapılacaklar: Git'e dokunulmaz (kök kural); kişisel veri, `.env`, poster cache repoya girmez; testlerde gerçek ağ yok; letterboxd.com'a istek atılmaz.
