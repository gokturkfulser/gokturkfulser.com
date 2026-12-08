# finalcut/ → Cloudflare Workers Builds kurulumu

Hedef: `gokturkfulser-finalcut` Worker'ı bu repodan her `main` push'unda `finalcut.gokturkfulser.com`'a yayımlanır. Yöntem [lab/DEPLOY.md](../lab/DEPLOY.md) ile aynıdır; ad, komutlar ve watch path'ler `finalcut` içindir. Bu dosyadaki ekran adları lab/DEPLOY.md'deki gerçek akıştan alınmıştır; dashboard'da farklı görünürse oradaki adı esas alın.

## 1. Repo bağlama

1. dash.cloudflare.com → **Workers & Pages** → **Create application** → **Import a repository** → **GitHub** → `gokturkfulser/gokturkfulser.com`.
2. **Project name: `gokturkfulser-finalcut`** (`finalcut/wrangler.jsonc` `name` ile birebir aynı). **Production branch: `main`**.

## 2. Build ayarları

Root directory'yi **boş bırakın** (repo kökü).

| Alan | Değer |
| --- | --- |
| Build command | `pnpm --filter finalcut build` |
| Deploy command | `pnpm --filter finalcut exec wrangler deploy` |
| Preview command | `pnpm --filter finalcut exec wrangler preview` (olmazsa `… wrangler versions upload`) |

Build önce birim testlerini ve tip kontrolünü çalıştırır; başarısızsa deploy yapılmaz. Node `.nvmrc`'den, pnpm `packageManager`'dan gelir.

## 3. Build watch paths

Varsayılan `*` include'unu silin, sonra ekleyin:

```
finalcut/*
package.json
pnpm-lock.yaml
pnpm-workspace.yaml
.nvmrc
```

Exclude: boş.

## 4. Değişkenler

Gerekmiyor. Servis adresi (`wrapped.gokturkfulser.com`) kodda sabittir; Worker'ın gizli bilgisi yok.

## 5. Custom domain

`gokturkfulser-finalcut` → **Settings → Domains & Routes → Add → Custom domain** → `finalcut.gokturkfulser.com`. DNS kaydını Cloudflare oluşturur.

## 6. Lab yönlendirmesi

`lab.gokturkfulser.com/wrapped/*` → finalcut 301'leri `lab/public/_redirects`'tedir; **lab Worker'ının yeniden deploy edilmesiyle** devreye girer (lab build'i bu değişiklikle tetiklenir). Finalcut custom domain'i bağlanmadan lab'ı deploy ederseniz eski linkler henüz açılmayan bir adrese gider; sırayı bu şekilde tutun: önce finalcut deploy + domain, sonra lab.

## 7. Servis (VPS, Contabo)

Final Cut'ın verisi `wrapped.gokturkfulser.com`'dan gelir; servis ayakta olmadan form, hikâyeler ve OG görselleri çalışmaz. VPS kurulumu ve servis adımları [infra/README.md](../infra/README.md) "VPS alındığı gün (Contabo)" bölümündedir (7. adım: `wrapped` + `CORS_ORIGINS=https://finalcut.gokturkfulser.com`). **Sıra:** önce servis ve 7. adımdaki `curl` kontrolleri, sonra bu Worker'ın domain'i, en son lab yeniden deploy.

## 8. Doğrulama

```powershell
curl.exe -sI https://finalcut.gokturkfulser.com/                       # CSP (frame-ancestors 'none'), 200
curl.exe -s https://finalcut.gokturkfulser.com/u/gokturkfulser/2026 | Select-String "og:"   # og:title/description/image, twitter:card
curl.exe -s https://finalcut.gokturkfulser.com/tr/u/gokturkfulser/2026 | Select-String "og:image"  # ...?dil=tr
curl.exe -s -o NUL -w "%{http_code}`n" https://finalcut.gokturkfulser.com/yok/saçma   # 404
curl.exe -sI https://lab.gokturkfulser.com/wrapped/                    # 301 → finalcut (lab deploy'undan sonra)
```

Sonra tarayıcıda: bir yıl özeti aç, `?s=` ile slayt paylaş, dil düğmesi, paylaşım kartı indir.
