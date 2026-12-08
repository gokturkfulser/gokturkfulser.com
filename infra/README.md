# infra

Tek bir VPS'in (şu an **Contabo**, x86, Ubuntu 24.04) altyapı kodu. Hiçbir şey sağlayıcıya özgü değildir
(sağlayıcının panelinde yalnızca sunucu ve isteğe bağlı firewall vardır). Tüm imajlar çok mimarilidir
(amd64 + arm64), yani x86 ve ARM sunucuda aynı dosyalar çalışır.

```
internet ──▶ Cloudflare ──▶ tunnel gokturkfulser-vps ──▶ cloudflared ──▶ Traefik ──▶ servisler
                 (TLS burada biter; VPS'te hiçbir port açık değil)        (edge ağı)
```

| Yol | Amaç |
| --- | --- |
| `bootstrap.sh` | Sunucu ilk kurulumu (kullanıcı, SSH, ufw, fail2ban, otomatik güncelleme, Docker) |
| `core/` | Traefik + cloudflared + docker-socket-proxy; `edge` ağını oluşturur |
| `apps/_template/` | Yeni servis şablonu; `apps/ornek/` traefik/whoami örneği |
| `monitoring/` | Uptime Kuma (`status.gokturkfulser.com`) |
| `backup/` | restic → R2 (`gokturkfulser-backup`), systemd timer, restore |
| `templates/` | Servis şablonları: `fastapi-service/` (+ ayrı repolar için `templates/README.md`) |
| `scripts/` | VPS komutları: `core-up.sh`, `app-up.sh <ad>`, `app-down.sh <ad>`, `ghcr-login.sh`; `validate.sh` (CI) |
| `local.env` | Yerel test değişkenleri (`DOMAIN=localhost`; gizli bilgi yok) |

Gizli bilgiler yalnızca `.env.example` şablonlarındadır; gerçek `.env` dosyaları git'e girmez.

## Yerelde test (Windows + Docker Desktop/WSL2)

Kök dizinden, PowerShell'de:

```powershell
pnpm infra:up      # core (cloudflared kapalı) + ornek + monitoring
pnpm infra:logs    # core loglarını izle
pnpm infra:down    # hepsini kapat (volume'lar silinmez)
```

Traefik `127.0.0.1:80`'de dinler; host kuralları `<app>.localhost`. Windows'ta `*.localhost` çözümlemesine
güvenme, `Host` başlığıyla dene:

```powershell
curl.exe -i -H "Host: ornek.localhost"  http://localhost   # whoami çıktısı (200)
curl.exe -i -H "Host: status.localhost" http://localhost   # Uptime Kuma (302 /setup-database)
curl.exe -i -H "Host: yok.localhost"    http://localhost   # 404 (Traefik'te kural yok)
```

Doğrulama (LF satır sonu, shellcheck, actionlint, `docker compose config`): `pnpm infra:check`
(bash gerekir: Git Bash/WSL; shellcheck/actionlint yoksa Docker imajıyla çalışır). CI de aynısını çalıştırır.

Yedek akışını yerelde denemek için `backup/.env` içine `RESTIC_REPOSITORY=/repo`, `RESTIC_PASSWORD=...` ve
`RESTIC_LOCAL_VOLUME=restic-local-test` yazıp `bash infra/backup/backup.sh` çalıştır (R2'ye gitmez).

## Cloudflare DNS: wildcard kaydı mevcut kayıtları ezmez

Cloudflare DNS belgesine göre ([Wildcard DNS records](https://developers.cloudflare.com/dns/manage-dns-records/reference/wildcard-dns-records/)):

- "A wildcard record applies only when no exact record exists at the queried name." Yani `*.gokturkfulser.com`
  yalnızca **tanımsız** isimleri yakalar. Açıkça tanımlı apex, `www` (AAAA `100::`), `lab` (Worker) ve diğer
  kayıtların kendi içerikleri geçerli kalır. Belge e-postadan özel olarak söz etmez; aynı kural gereği tam
  eşleşen MX/TXT kayıtları (apex'teki Email Routing kayıtları, `_dmarc`, DKIM vb.) da etkilenmez.
- Bir isimde kayıt varsa wildcard o isim ve altı için uygulanmaz.
- Wildcard ilk etikette çalışır ve varsayılan olarak çok seviyelidir: `a.b.gokturkfulser.com` da yakalanır.
  Universal SSL yalnızca `*.gokturkfulser.com` (ilk seviye) için sertifika verir; bu yüzden uygulamaları
  tek seviyede tut (`ornek.gokturkfulser.com`), `x.ornek.gokturkfulser.com` kullanma.
- Tüm planlarda oluşturulabilir ve proxy'lenebilir (turuncu bulut).

Bunun doğrudan sonucu: wildcard açıldığı andan itibaren **her tanımsız subdomain tunnel'a düşer** (Traefik'te
kural yoksa 404). Bu yüzden yeni servis için DNS kaydı gerekmez, ama yönetim panelleri (status) Access ile
korunmadan yayına alınmamalıdır (aşağıya bak).

Tunnel yönlendirme kaydı: panelde eklenen tekil "published application" rotası için Cloudflare CNAME'i
kendisi oluşturur. Joker (`*`) rota için kaydın otomatik oluştuğunu belgelerden doğrulayamadım; oluşmazsa elle
ekle: **DNS → Records → Add record**: `CNAME`, ad `*`, hedef `<TUNNEL_UUID>.cfargotunnel.com`, **Proxied**.
Bu `*` kaydı dışında mevcut hiçbir kaydı değiştirme/silme.

## VPS alındığı gün (Contabo)

Her adımda yerin etiketi: **[PS]** Windows PowerShell, **[VPS]** sunucuda SSH, **[CF]** Cloudflare dashboard,
**[GH]** GitHub, **[Contabo]** Contabo Customer Control Panel. Contabo panel etiketleri Contabo'nun yardım
sayfalarından alınmıştır ve arayüz değişmiş olabilir; etiket bulunamazsa panelde en yakın ada bakın.

### Lansman için zorunlu / sonraya kalabilir

| Adım | Lansman için |
| --- | --- |
| 1 İlk SSH, 2 bootstrap, 3 repo, 4 GHCR, 5 tunnel + DNS, 6 core, 7 wrapped, 8 Letterboxd testi, 12 finalcut deploy, 13 uçtan uca | **Zorunlu** |
| 9 Yedek (restic → R2) | **Lansmandan önce önerilir.** Olmadan VPS diski bozulursa SQLite'taki tüm snapshot/profil verisi gider; ilk yüzlerce kullanıcıdan sonra riskli |
| Contabo firewall (2b) | İsteğe bağlı ikinci katman (aşağıdaki gerekçe) |
| 10 Uptime Kuma + Access | Sonraya kalabilir (ilk hafta); Access'siz başlatma |
| 11 GitHub otomatik deploy | Sonraya kalabilir; elle `app-up.sh wrapped` yeterli |
| `ornek`, `ornek-api` | **Kurma** (aşağıya bak) |

### Contabo'ya özgü farklar (Hetzner'e göre)

- **Varsayılan kullanıcı `root`** (Contabo yardım sayfası: "root (default, unless you use a custom image)"), parola siparişte belirlenen parola. `bootstrap.sh` root'un `authorized_keys` dosyasını `deploy` kullanıcısına kopyalar; siparişte eklediğiniz SSH anahtarının root'a mı kurulduğu Contabo sayfalarında **doğrulanmadı**. Anahtar `authorized_keys`'te yoksa script güvenli şekilde durur (SSH sertleştirilmez, kilitlenmezsiniz).
- **Firewall ayrı üründür** (Network Services altında, ücretsiz, tüm VPS'lerde): sunucuya atanana kadar hiçbir şeyi süzmez; atandığında **tüm gelen trafik varsayılan olarak DROP**'tur (silinemeyen kural), giden trafik tamamen serbesttir. Bu yüzden önce SSH kuralını ekleyin, sonra atayın.
- **Hetzner'deki "private network", cloud-init, ARM seçeneği yoktur/ilgisizdir;** Contabo'da sunucu x86'dır. Cloud-init'in Contabo'daki davranışı ve hostname ayarı Contabo sayfalarında **doğrulanmadı**; `bootstrap.sh` hostname'e dokunmaz.
- **Giden trafik:** Contabo yardım sayfalarında 25 dahil giden port engeli bulunamadı (**doğrulanmadı**, yalnızca "dakikada ~25 e-posta" sınırı var; biz e-posta göndermiyoruz). Adil kullanım: aşırı/aksatıcı trafikte kısıtlama hakkı saklı; Letterboxd bütçemiz (120 istek/saat) bunun çok altındadır.
- **Docker/MTU:** Contabo'nun Docker notu bulunamadı. Bazı sağlayıcılarda konteyner MTU'su sorun çıkarır; 6. adımdan sonra aşağıdaki "MTU kontrolü"nü çalıştırın.
- **Yedek:** Contabo "Auto Backup" eklentisi (günde bir, 10 gün) vardır ama biz kullanmıyoruz; yedek yolu restic → R2'dir (9. adım). Contabo dosyalarınızı yedeklemez.
- **Plan/fiyat:** Contabo ürün adları değişmiş (sayfada "Cloud VPS 4": 4 vCPU, 8 GB RAM, 100 GB SSD; ~€5,76–6,40/ay, KDV dahil mi **doğrulanmadı**). 1 aylık kısa sözleşmelerde bir kurulum ücreti olabilir; tutarı sayfada bulunamadı, siparişte görürsünüz (12+ ay sözleşmede alınmadığı belirtiliyor).

### Firewall önerisi: ufw yeterli, Contabo firewall isteğe bağlı

- Hiçbir servis host portu yayımlamıyor; web trafiği tunnel üzerinden **giden** bağlantıyla geliyor. Dışarıdan açık olması gereken tek port SSH. `bootstrap.sh`'in ufw'si (yalnızca SSH, hız sınırlı) + fail2ban + parola girişi kapalı anahtar-only SSH bunu karşılar; ufw tek başına yeterlidir.
- Contabo firewall'ı **ek katmandır**: Docker'ın ufw'yi atlayan yayımlama davranışına karşı (biri ileride yanlışlıkla `ports:` eklerse) sigorta olur, ağ düzeyinde gürültüyü sunucuya ulaşmadan keser, ücretsizdir. Dezavantajı: yanlış kuralda kendinizi kilitlersiniz (çare: panelden VNC console). Ben **kurmanızı** öneririm ama SSH kaynağını `Any` bırakın (ev IP'niz değişebilir; sıkılaştırma anahtar-only SSH ve fail2ban'dadır).
- Kurulumu 2b'dedir; bootstrap'tan sonra yapın.

### 0. Ön kontrol — [CF] Cloudflare'de ne var?

Aşağıdakilere bakın ve **varsa ilgili adımı atlayın**:
1. Zero Trust → Networking → Tunnels: `gokturkfulser-vps` var mı? (→ 5. adımda yalnızca token)
2. DNS → Records: `*` (CNAME, Proxied, `<UUID>.cfargotunnel.com`) var mı? (→ 5. adımın 4. maddesi)
3. R2 → bucket `gokturkfulser-backup` var mı? (→ 9. adım)

### 1. İlk SSH — [PS] Windows PowerShell

1. Sipariş tamamlanınca **"Your login data!"** e-postası gelir (IP, kullanıcı adı, VNC bilgileri; sunucu parolasını içermez, onu siparişte siz belirlediniz). Gelmediyse spam klasörüne ve Contabo "Order Status" sayfasına bakın.
2. Aynı bilgiler panelde **Compute → VPS/VDS** altında da görünür (Contabo yardım sayfası). IP'yi not edin.
3. PowerShell'de (OpenSSH istemcisi Windows 11'de hazırdır):
   ```powershell
   ssh root@<IP>
   ```
   İlk bağlantıda parmak izi sorusuna `yes`. **Beklenen:** Ubuntu 24.04 karşılama metni ve `root@...:~#` istemi.
4. **Olmazsa:**
   - `Permission denied (publickey)`: anahtar sunucuya kurulmamış olabilir. Parolayla girmeyi deneyin (`ssh -o PreferredAuthentications=password root@<IP>`); olmuyorsa panelde **Compute → VPS/VDS** → sunucunun **More** menüsü → **Reset credentials** ile root parolasını sıfırlayın (2–3 dk sürer, Contabo sayfasına göre yalnızca root için çalışır), sonra tekrar deneyin.
   - Hiç bağlanamıyorsanız panelden **VNC** konsoluyla girin (VNC şifresi e-postadaki ayrı şifredir).
5. Sistemi güncelleyin:
   ```bash
   apt-get update && apt-get -y upgrade && apt-get install -y git
   [ -f /var/run/reboot-required ] && echo "yeniden başlat: reboot"
   ```
   Çekirdek güncellendiyse `reboot` edin, 1 dakika sonra tekrar `ssh root@<IP>`.

### 2. bootstrap.sh — [PS] + [VPS]

1. [PS] repo kökünden dosyayı kopyalayın:
   ```powershell
   scp infra\bootstrap.sh root@<IP>:/root/
   ```
2. [VPS] çalıştırın. Siparişte eklediğiniz anahtar root'a kurulduysa ek bir şey vermeden çalıştırın (script root'un anahtarını `deploy`'a kopyalar):
   ```bash
   sed -i 's/\r$//' /root/bootstrap.sh     # dosya Windows'tan CRLF'le geldiyse zararsız
   bash /root/bootstrap.sh
   ```
   Anahtarı elle vermek isterseniz [PS]: `Get-Content $env:USERPROFILE\.ssh\id_ed25519.pub` çıktısını
   `sudo DEPLOY_SSH_PUBKEY="ssh-ed25519 AAAA… ad" bash /root/bootstrap.sh` ile verin.
   **Beklenen:** her adım `==> …` ile akar, sonda "Bootstrap tamam".
   **Olmazsa:** `HATA: .../authorized_keys boş` → anahtar yok; yukarıdaki `DEPLOY_SSH_PUBKEY` yoluyla tekrar çalıştırın (idempotent). `Ubuntu için yazıldı` hatası → yanlış imaj, panelden Ubuntu 24.04 kurun.
3. **Root oturumunu KAPATMADAN** yeni bir PowerShell'de:
   ```powershell
   ssh deploy@<IP>
   ```
   **Beklenen:** `deploy@...:~$`. Çalışmazsa root oturumunda `/home/deploy/.ssh/authorized_keys` ve `/etc/ssh/sshd_config.d/00-gokturkfulser.conf` içeriğine bakın; düzeltene kadar root oturumunu açık tutun. Bundan sonra root girişi kapalıdır.

### 2b. Contabo firewall (isteğe bağlı ama önerilir) — [Contabo]

1. Customer Control Panel → **Network Services → Firewalling**. Yeni firewall oluşturun (ad, isteğe bağlı açıklama → **Create firewall**).
2. Firewall'ın adına tıklayın → **Inbound Rules → Add rule to firewall**: *Type of Traffic* **SSH** (ya da özel: Protocol **TCP**, Port(s) **22**), *Source(s)* **Any**. **Add Rule**. HTTP/HTTPS **eklemeyin** (trafik tunnel ile gelir); başka kural gerekmez.
3. Aynı firewall'ın **Active VPS/VDS** sekmesinde sunucuyu ekleyip kaydedin. Kurallar hemen uygulanır.
4. **Doğrulama:** [PS] `ssh deploy@<IP>` hâlâ çalışmalı; 80/443'ün dışarıdan kapalı olduğunu `Test-NetConnection <IP> -Port 80` (`TcpTestSucceeded : False`) ile görün.
5. **Kilitlenirseniz:** panelden VNC konsoluyla girin, firewall'dan sunucuyu çıkarın.

### 3. Repo'yu sunucuya al (private repo) — VPS, `deploy` kullanıcısı

`deploy` olarak:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" -C "gokturkfulser-vps"
cat ~/.ssh/github_deploy.pub
```

GitHub → repo `gokturkfulser/gokturkfulser.com` → Settings → Deploy keys → Add (salt-okunur, "Allow write
access" işaretleme). Sonra:

```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
chmod 600 ~/.ssh/config
git clone git@github.com:gokturkfulser/gokturkfulser.com.git /opt/gokturkfulser
cd /opt/gokturkfulser/infra
```

### 4. GHCR girişi (private image'lar) — VPS

Repo private olduğu için GHCR image'ları da private. VPS'in çekebilmesi için **yalnızca `read:packages`**
yetkili bir token kullan (GHCR için **classic** PAT gerekir; fine-grained token'lar GitHub Packages'i
desteklemez). GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic) → yalnızca
`read:packages`.

```bash
cp .env.example .env && chmod 600 .env && nano .env     # GHCR_TOKEN=...
./scripts/ghcr-login.sh                                  # docker login ghcr.io
```

Token yalnızca sunucudaki `infra/.env`'dedir; repo'ya girmez. Bu token write yetkisi taşımaz; image
yayınlamak için kullanılmaz (o iş GitHub Actions'ta `GITHUB_TOKEN` ile yapılır).

### 5. Cloudflare Tunnel (gokturkfulser-vps) ve wildcard hostname — Cloudflare dashboard

> **Zaten varsa atla:** Zero Trust → Networking → Tunnels altında `gokturkfulser-vps` varsa ve Published application route'ları `*` → `traefik:80` ise yalnızca token'ı kopyala (tunnel sayfasından). Wildcard `*` DNS kaydı da varsa 4. maddeyi atla.

1. Cloudflare Zero Trust → **Networking → Tunnels → Create a tunnel** → ad: `gokturkfulser-vps`.
2. Ortam olarak **Docker**'ı seç; komutu **çalıştırma**, yalnızca token'ı (`eyJ...`) kopyala.
3. Tunnel → **Published application routes → Add**: Subdomain `*`, Domain `gokturkfulser.com`, Service
   **HTTP**, URL `traefik:80`.
4. DNS'te `*` CNAME'inin (proxied, `<UUID>.cfargotunnel.com`) olduğunu kontrol et; yoksa yukarıdaki gibi ekle.
5. **Mevcut kayıtları kontrol et** (wildcard sonrası): apex, `www`, `lab` ve e-posta kayıtları değişmemiş
   olmalı; siteleri aç ve bir test e-postası gönder.

### 6. Çekirdeği başlat — VPS

```bash
cd /opt/gokturkfulser/infra
cp core/.env.example core/.env && chmod 600 core/.env && nano core/.env   # TUNNEL_TOKEN=eyJ...
./scripts/core-up.sh
docker compose -f core/compose.yml ps        # üçü de healthy
```

Tunnel'ın Cloudflare panelinde **Healthy** görünmesini bekle.

### 7. wrapped servisi — [VPS]

Önkoşul: `service-wrapped.yml` `main`'de çalışıp image'ı GHCR'a yayımlamış olmalı ([GH] Actions sekmesinde yeşil, repo sayfasında Packages altında `gokturkfulser-wrapped`). Yoksa `app-up.sh` image'ı çekemez.

```bash
cd /opt/gokturkfulser/infra
cp apps/wrapped/.env.example apps/wrapped/.env && chmod 600 apps/wrapped/.env
nano apps/wrapped/.env
```

`.env` içine (başındaki `#`'leri kaldırarak) şunları yazın:

```
ENVIRONMENT=production
LOG_LEVEL=INFO
TMDB_API_KEY=<TMDB v3 anahtarınız>
CORS_ORIGINS=https://finalcut.gokturkfulser.com
SCRAPE_ENABLED=false
```

`SCRAPE_ENABLED=false` kullanıcı adıyla scrape yolunu kapatır (8. adımda VPS IP'si engelliyse zorunlu): `POST /imports/scrape` Letterboxd'a hiç gitmeden 503 `scrape_disabled` döner, `GET /config` arayüze `{"scrape_enabled": false}` söyler ve arayüz yalnızca ZIP yükleme formunu gösterir.

`CORS_ORIGINS` verilmezse varsayılan zaten finalcut origin'ini ve yerel geliştirme origin'lerini içerir; üretimde yalnızca finalcut'a daraltmak için yazılır.

```bash
./scripts/app-up.sh wrapped
docker inspect --format '{{.State.Health.Status}}' gokturkfulser-wrapped-wrapped-1
```

**Beklenen:** `app-up.sh` sonunda `wrapped ... healthy`; `inspect` `healthy` yazar (ilk 15 sn `starting` olabilir).
**Olmazsa:** `pull access denied` → 4. adım (GHCR girişi) ya da image henüz yayımlanmamış; `docker logs gokturkfulser-wrapped-wrapped-1 --tail 50` ile hata mesajına bakın; `unhealthy` ise genelde `.env` biçimi.

Dışarıdan doğrulama — [PS]:

```powershell
curl.exe -s https://wrapped.gokturkfulser.com/health
# {"status":"ok","service":"wrapped","version":"..."}
curl.exe -s -i -H "Origin: https://finalcut.gokturkfulser.com" https://wrapped.gokturkfulser.com/health | Select-String "access-control-allow-origin"
# access-control-allow-origin: https://finalcut.gokturkfulser.com
curl.exe -s -o NUL -w "%{http_code}`n" "https://wrapped.gokturkfulser.com/og/default.png"   # 200
```

Olmazsa: DNS çözümlenmiyorsa 5. adımdaki `*` kaydını kontrol edin; Cloudflare hata sayfası (1033/502) geliyorsa `docker compose -f core/compose.yml ps` ile cloudflared/Traefik sağlığına bakın ve tunnel'ın [CF]'de **Healthy** olduğunu doğrulayın; 404 geliyorsa Traefik kuralı (`Host(wrapped.gokturkfulser.com)`) ve `edge` ağı.

### 8. Letterboxd erişim testi — [VPS]

Datacenter IP'sinin Letterboxd'a erişip erişemediğini bir kez deneyin (tek istek):

```bash
docker exec gokturkfulser-wrapped-wrapped-1 python -c "import httpx;r=httpx.get('https://letterboxd.com/<kullanici>/diary/films/for/2026/',headers={'User-Agent':'gokturkfulser-wrapped/0.1'});print(r.status_code,'Just a moment' in r.text[:4000])"
```

| Çıktı | Anlamı | Ne yapmalı |
| --- | --- | --- |
| `200 False` | Erişim var | Bir şey yapmayın; saatlik bütçe (120) ve 30 dk devre kesici korur |
| `200 True` | Cloudflare challenge sayfası (fiilen engel) | 403 gibi davranın |
| `403 …` | Veri merkezi IP'si engelli | Scrape bu sunucuda çalışmaz: **ZIP birincil yol**. Servis scrape'i `letterboxd_blocked` olarak işler ve 30 dk devre kesici açar; kullanıcı adı yolunda "engellendi" görünür. `apps/wrapped/.env` içinde `SCRAPE_ENABLED=false` olmalı; arayüz kullanıcı adı sekmesini gizler ve yalnızca ZIP formunu gösterir |
| `429 …` | Hız sınırı | Birkaç dakika bekleyip bir kez daha deneyin; sürerse 403 gibi |
| bağlantı hatası/zaman aşımı | Giden ağ sorunu | `curl -sI https://letterboxd.com` ile sunucudan deneyin; Docker MTU kontrolü (aşağıdaki not) |

Testi tekrar tekrar çalıştırmayın (her çalıştırma engel riskidir). Sonucu not edin.

**MTU kontrolü (Docker ağı)** — 6. adımdan sonra bir kez:
```bash
ip -o link show | awk '{print $2, $4, $5}' | head      # ana arayüzün MTU'su (genelde 1500)
docker run --rm --network edge alpine sh -c 'wget -q -O- https://api.themoviedb.org/3 2>&1 | head -c 80'
```
Konteynerden TMDB'ye ulaşılıyorsa (HTTP/JSON yanıtı) sorun yok. Zaman aşımı alıyor ama ana makineden `curl` çalışıyorsa MTU şüphesi: Contabo sayfalarında bu konuda not bulunamadı (**doğrulanmadı**); `edge` ağını düşük MTU ile yeniden oluşturmak gerekir (`core/compose.yml` → `networks.edge.driver_opts: com.docker.network.driver.mtu: "1450"`). Sorun yoksa dokunmayın.

### 9. Yedek kurulumu ve doğrulama (lansmandan önce önerilir)

1. Cloudflare → **R2** → bucket `gokturkfulser-backup` (yoksa oluştur). **Manage API tokens** → Object
   Read & Write, yalnızca bu bucket'a kısıtlı token; Access Key ID/Secret'ı kaydet.
2. `cp backup/.env.example backup/.env && nano backup/.env`: `<CLOUDFLARE_ACCOUNT_ID>`, anahtarlar ve güçlü bir
   `RESTIC_PASSWORD` (parola yöneticisine de kaydet; kaybedersen yedekler açılmaz). Değerleri tırnaksız yaz.
3. İlk yedeği elle al: `./backup/backup.sh` (repoyu kendisi `init` eder, sonda `restic check` çalışır).
4. Zamanlayıcıyı kur: `sudo ./backup/install-timer.sh`; her gün ~03:30 (+0–15 dk rastgele), kaçırılan çalışma
   açılışta yapılır. Kontrol: `systemctl list-timers gokturkfulser-backup.timer`,
   `journalctl -u gokturkfulser-backup.service -n 50`.
5. Doğrula: `./backup/restore.sh list` snapshot göstermeli; R2 panelinde bucket dolu olmalı.
6. Geri yükleme tatbikatı (bir kez, sonra aralıklı): `./scripts/app-down.sh monitoring`, ardından
   `./backup/restore.sh gokturkfulser-monitoring_uptime-kuma-data` (veya `... <volume> <snapshot-id>`), sonra
   `./scripts/app-up.sh monitoring`. Script, volume'u çalışan bir konteyner kullanıyorsa reddeder.

Kapsam ve saklama: yalnızca `com.gokturkfulser.backup=true` etiketli volume'lar yedeklenir (Uptime Kuma'nınki
etiketli; yeni servislerde volume'a bu etiketi ekle). Saklama: 7 günlük, 4 haftalık, 6 aylık
(`backup/.env` içindeki `KEEP_*`).

#### Yedek tutarlılığı: veritabanı dump'ı (`com.gokturkfulser.backup.pre`)

Yedek çalışan servisten alınır; açık bir SQLite/Postgres dosyasını doğrudan kopyalamak bozuk yedek verebilir.
Veritabanı kullanan servis, yedekten **önce** konteynerinde çalışacak dump komutunu label ile bildirir:

```yaml
services:
  db:
    labels:
      # SQLite (python imajında sqlite3 CLI yok; standart kütüphane yeter). ">-" satırları birleştirir.
      com.gokturkfulser.backup.pre: >-
        python -c "import sqlite3;
        sqlite3.connect('/data/app.db').backup(sqlite3.connect('/data/dump.sqlite'))"
      # Postgres: "pg_dump -U $$POSTGRES_USER -Fc -f /backups/db.dump $$POSTGRES_DB"  (compose'ta $ için $$)
    volumes:
      - data:/data
volumes:
  data:
    labels:
      com.gokturkfulser.backup: "true"   # dump'ın yazıldığı volume yedeklenenler arasında olmalı
```

`backup.sh`, `com.gokturkfulser.backup.pre` etiketli **çalışan** konteynerlerde komutu `sh -c` ile çalıştırır
(zaman aşımı `BACKUP_PRE_TIMEOUT`, varsayılan 600 sn), sonra volume'ları yedekler; dump böylece yedeğe girer.
Kurallar: komut dump'ı her çalışmada **üzerine yazmalı**; dump, yedeklenen (etiketli) bir volume'a yazılmalı;
komut konteynerin kendi imajında çalışabilmeli. Komut başarısız olursa yedek yine alınır (diğer servisler ve önceki
dump korunur) ama script sonda `exit 1` verir, yani `gokturkfulser-backup.service` "failed" görünür. Geri
yüklemede dump'ı kullan (`restore.sh` volume'u geri koyar; Postgres için `pg_restore`, SQLite için `dump.sqlite`'ı
`app.db` yap). Şablonlardaki compose.yml'lerde bu etiket yorum satırı olarak örneklenir; `ornek`/`ornek-api` kullanmaz.

#### wrapped yedeği ve geri yükleme testi (SQLite)

`apps/wrapped/compose.yml`: `wrapped-data` volume'u yedek etiketli (içinde `app.db` + yedek öncesi üretilen `dump.sqlite`),
`wrapped-posters` (poster/portre/OG önbelleği) **etiketsiz = yedeğe girmez** (yeniden indirilir/üretilir). Volume adı
`gokturkfulser-wrapped_wrapped-data` (compose proje adı + volume adı; `docker volume ls` ile doğrula). Yedek sırasında
`backup.sh` önce konteynerde `sqlite3 .backup` ile tutarlı `dump.sqlite` üretir (WAL açıkken `app.db`'yi doğrudan kopyalamak
tutarsız olabilir; kurtarmada **dump.sqlite** kullanılır).

1. **R2 token (yalnızca bu bucket):** Cloudflare → R2 → bucket `gokturkfulser-backup` → **Manage API tokens → Create API token**:
   Permission **Object Read & Write**, *Specify bucket(s)* → yalnızca `gokturkfulser-backup`. Çıkan **Access Key ID** ve
   **Secret Access Key**'i bir kez görürsün; ayrıca R2 sayfasındaki **Account ID**'yi not al.
2. **Dosya (VPS):** `cd ~/gokturkfulser.com/infra/backup && cp .env.example .env && chmod 600 .env && nano .env`. Doldurulacak satırlar
   (tırnaksız): `RESTIC_REPOSITORY=s3:https://<ACCOUNT_ID>.r2.cloudflarestorage.com/gokturkfulser-backup`,
   `AWS_ACCESS_KEY_ID=<access key id>`, `AWS_SECRET_ACCESS_KEY=<secret>`, `AWS_DEFAULT_REGION=auto` (hazır),
   `RESTIC_PASSWORD=<uzun rastgele parola; parola yöneticisine de kaydet, kaybedersen yedekler açılmaz>`.
   `KEEP_*` varsayılanları (7/4/6) kalabilir. Değerleri sohbete/repo'ya yazma.
3. **İlk yedek:** `./backup.sh` (repo yoksa `restic init` yapar; sonda `restic check` + snapshot listesi). Çıktıda
   `Yedek öncesi komut [...wrapped...]` ve `Yedeklenen volume'lar: ... gokturkfulser-wrapped_wrapped-data` görünmeli.
4. **Zamanlayıcı:** `sudo ./install-timer.sh` (günlük ~03:30). `systemctl list-timers gokturkfulser-backup.timer` ve ertesi gün
   `journalctl -u gokturkfulser-backup.service -n 50`.
5. **Geri yükleme testi (canlıya dokunmadan):** `./restore-test.sh gokturkfulser-wrapped_wrapped-data` — `dump.sqlite`'ı geçici bir klasöre
   çıkarır, salt-okunur açar, `integrity_check: ok` ve tablo satır sayılarını (films, diary_entries, ...) yazar, klasörü siler.
   Gerçek geri yükleme (felaket): `../scripts/app-down.sh wrapped`, `./restore.sh gokturkfulser-wrapped_wrapped-data`, sonra
   `dump.sqlite`'ı `app.db` yap (`docker run --rm -v gokturkfulser-wrapped_wrapped-data:/d alpine sh -c "cd /d && rm -f app.db-wal app.db-shm && cp dump.sqlite app.db"`),
   `../scripts/app-up.sh wrapped`. Testi ayda bir tekrarla; ayrıca R2 panelinde bucket boyutunun büyüdüğüne bak.

### 10. Uptime Kuma ve Access koruması (lansmandan sonraki ilk hafta)

Wildcard açık olduğu için `status.gokturkfulser.com` Uptime Kuma'yı başlatır başlatmaz internete açılır ve ilk
kurulum ekranı (admin hesabı oluşturma) ilk gelene verilir. **Önce Access'i kur, sonra servisi başlat.**

1. Zero Trust → **Access controls → Applications → Add an application → Self-hosted**.
2. Ad: `status`. Destination: public hostname `status.gokturkfulser.com` (Path boş: tüm trafik).
3. Policy → **Add a policy**: Action **Allow**; Include selector **Cloudflare Account Member**
   (arayüzde "Cloudflare account"), hesap boş = bu hesap. Bu seçici yalnızca Cloudflare kimlik sağlayıcısı
   etkinse görünür; Settings → Authentication → Login methods bölümünden **Cloudflare**'i ekle (yeni hesaplarda
   varsayılandır).
4. Kaydet. Tarayıcıda `https://status.gokturkfulser.com` Cloudflare giriş ekranına yönlenmeli (gizli
   pencerede dene). Politikada Include → Everyone **olmamalı**; o herkese açar.
5. Şimdi servisi başlat ve ilk kurulumu tamamla (admin hesabı, ardından 2FA aç):
   ```bash
   ./scripts/app-up.sh monitoring
   ./scripts/app-up.sh ornek      # isteğe bağlı: https://ornek.gokturkfulser.com
   ```
6. Kuma'da izlenecek monitörleri ekle (gokturkfulser.com, lab.gokturkfulser.com). Herkese açık bir durum
   sayfası istersen yalnızca `status.gokturkfulser.com/status/*` yolu için ayrı bir Access uygulaması + Bypass
   politikası oluştur; yönetim paneli korumalı kalsın.

`ornek` herkese açıktır; işin bitince `./scripts/app-down.sh ornek`.

### 11. GitHub secret/variable'ları (otomatik deploy; isteğe bağlı)

- **Şu an gerekmez.** `infra.yml` yalnızca doğrulama yapar; secret kullanmaz.
- Servis image'larını `ghcr.io/gokturkfulser/gokturkfulser-<app>` olarak yayınlayan workflow'lar
  (`services/` görevi) `GITHUB_TOKEN` ile (`permissions: packages: write`) push eder; ek secret gerekmez.
- Servis workflow'larındaki (`service-<app>.yml`) deploy job'u yalnızca repo variable'ı `DEPLOY_TARGET` = `vps`
  ise çalışır; tanımlı değilken atlanır ve workflow yeşil kalır. Açmak için (Settings → Secrets and variables →
  Actions): variables `DEPLOY_TARGET=vps`, `VPS_HOST`, `VPS_USER` (= `deploy`); secrets `VPS_SSH_KEY` (yalnızca bu
  iş için üretilmiş, `deploy`a yetkilendirilmiş ayrı anahtar), `VPS_KNOWN_HOSTS` (`ssh-keyscan <ip>` çıktısı).
  Deploy sunucuda `git pull --ff-only` + `IMAGE_TAG=sha-<7> app-up.sh <app>` çalıştırır. Elle `app-up.sh`
  yeniden çalıştırılırsa `IMAGE_TAG` yoksa `latest` (aynı image) kullanılır.
- Sunucudaki gizliler GitHub'a girmez: `infra/.env` (GHCR_TOKEN), `infra/core/.env` (TUNNEL_TOKEN),
  `infra/backup/.env` (R2 + restic).

### 12. finalcut Worker ve custom domain — [CF] + [GH]

`finalcut/DEPLOY.md`'yi baştan sona izleyin (Workers Builds bağlama, build/deploy komutları, watch path'ler, custom domain `finalcut.gokturkfulser.com`). **Sıra önemli:**

1. Önce wrapped servisi ayakta ve 7. adımdaki üç `curl` kontrolü geçmiş olsun (aksi halde finalcut açılır ama veri çekemez ve OG görselleri kırık olur).
2. Sonra finalcut deploy + custom domain: `curl.exe -sI https://finalcut.gokturkfulser.com/` → 200 ve `content-security-policy` başlığı.
3. **En son lab'ı yeniden deploy edin** (`lab/*`'e dokunan bir commit ya da Workers Builds'te yeniden build): `lab.gokturkfulser.com/wrapped/*` → finalcut 301'leri ancak finalcut domain'i hazırken anlamlıdır (kullanıcı olmadığı için boşa 301 zararsızdır, ama yine de bu sıra temizdir).

### 13. Uçtan uca kontrol listesi — [tarayıcı] + [PS]

1. `https://finalcut.gokturkfulser.com/` ve `/tr/` açılır; form, Final Cut markası, by-gokturkfulser.com bağlantısı, TMDB logosu görünür. Konsolda `securitypolicyviolation` yok (DevTools → Console).
2. **ZIP import:** Letterboxd export ZIP'ini yükleyin → "İçe aktarma" sayfası ilerler (`/import/<id>`) → bitince hikâye açılır (`/z/<id>/2026`).
3. Hikâye: 16 slayt sağa/sola gezilir, `?s=` slayt numarasını yansıtır, **TR/EN** düğmesi aynı slaytta kalır, sayfayı yenileyince aynı yer açılır.
4. Kapanış slaydı → kart seçin (Özet/Posters/Awards) → **Share**: telefonda sistem paylaşım penceresi, masaüstünde PNG iner; PNG 1080×1920, posterler görünür.
5. **OG önizleme** — [PS]:
   ```powershell
   curl.exe -s https://finalcut.gokturkfulser.com/z/<id>/2026 | Select-String 'og:image|og:title|twitter:card'
   curl.exe -s -o og.png -w "%{http_code} %{content_type}`n" "https://wrapped.gokturkfulser.com/og/snapshots/<id>/2026.png"   # 200 image/png
   ```
   `og.png` 1200×630 görseldir. Paylaşım önizlemesi için bir sohbet uygulamasına/sosyal ağa linki yapıştırıp bakın (önbellek yüzünden ilk deneme gecikebilir).
6. Nonsense yol: `curl.exe -s -o NUL -w "%{http_code}" https://finalcut.gokturkfulser.com/yok/sacma` → 404.
7. İsteğe bağlı kullanıcı adı yolu: 8. adımın sonucuna göre (`200 False` ise bir deneme; engelliyse beklenen davranış "engellendi" mesajıdır).
8. Sunucu tarafı: `docker compose -f apps/wrapped/compose.yml ps` healthy, `docker stats --no-stream` bellek 384 MB sınırının altında.

### `ornek` ve `ornek-api`: kurulmasın

`ornek` (traefik/whoami) ve `ornek-api` (şablon FastAPI servisi) altyapıyı denemek içindir, kendi başına bir işlevi yoktur. Herkese açık adresler (`ornek.`, `ornek-api.`) saldırı yüzeyi ve bellek tüketir (VPS'te zaten wrapped + Traefik + cloudflared + isteğe bağlı Kuma var). `wrapped` aynı şablondan üretildiği ve 7. adım onu gerçek servis olarak doğruladığı için ek bir deneme gerekmez. Kurmayın; ileride yeni bir servis eklerken şablonu yeniden denersiniz. (`service-ornek-api.yml` CI'da image üretmeye devam eder; zararsız.)


## Yeni servis ekleme

Aynı repoda FastAPI servisi (kök dizinden):

```powershell
pnpm service:new skor-api
```

Komut `infra/templates/fastapi-service/`'i `services/skor-api/` altına kopyalar, `infra/apps/skor-api/compose.yml`
ve `.github/workflows/service-skor-api.yml`'yi üretir (geçersiz ya da var olan ad anlaşılır hatayla durur).
Yerelde çalıştırma/test, Python sürüm gerekçesi ve CI akışı: `services/skor-api/README.md` (kaynağı
`templates/fastapi-service/README.md`). Ayrı repodaki projeler için: [templates/README.md](templates/README.md).

VPS'te, image GHCR'a yayınlandıktan sonra (ya da CI deploy'u açıksa otomatik):

```bash
cd /opt/gokturkfulser && git pull --ff-only
cp infra/apps/skor-api/.env.example infra/apps/skor-api/.env   # gerekiyorsa doldur
./scripts/app-up.sh skor-api     # https://skor-api.gokturkfulser.com, DNS kaydı gerekmez (wildcard)
```

Hazır image'lı (kendi kodumuz olmayan) uygulamalar için elle: `cp -r apps/_template apps/<ad>` ve `sablon` → `<ad>`.
Yerelde denemek için compose'u `docker compose --env-file infra/local.env -f infra/apps/<ad>/compose.yml up -d`
ile (core ayakta olmalı) çalıştır; adres `http://<ad>.localhost`.

## Güvenlik notları

- Docker, yayımlanan portları ufw'yi atlayarak açar. Bu yapıda **hiçbir servis `ports:` ile port yayımlamaz**
  (yalnızca yerel override'da Traefik `127.0.0.1:80`).
- Traefik Docker soketine doğrudan değil, salt-okunur `docker-socket-proxy` üzerinden erişir; proxy ağı
  `internal`dir. Traefik dashboard'u kapalıdır.
- `docker` grubu root eşdeğeridir; `deploy` hesabının SSH anahtarını koru.
- Tüm konteynerler `no-new-privileges`, CPU/RAM limitli ve log boyutu sınırlıdır.
