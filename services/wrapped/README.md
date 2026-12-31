# wrapped

FastAPI servisi (Python 3.14, uv). Prod adresi `https://wrapped.gokturkfulser.com`, yerelde
`http://wrapped.localhost`. Image: `ghcr.io/gokturkfulser/gokturkfulser-wrapped`.

Bu dizin `pnpm service:new <ad>` ile `infra/templates/fastapi-service/`'ten üretilir; compose dosyası
`infra/apps/wrapped/compose.yml`'de, CI `.github/workflows/service-wrapped.yml`'dedir.

## Ne yapar (Faz 1: veri alma)

Bir kullanıcının Letterboxd yıllık verisini iki yoldan alıp normalize ederek SQLite'a yazar; görselleştirme
sonraki fazın işidir. Arayüz: `finalcut/` (Final Cut; gerçek yollar `/`, `/import/<id>`, `/u/<kullanici>/<yil>`, `/z/<id>/<yil>`).

- **ScrapeSource** (`app/sources/scrape.py`): **yalnızca** `/<kullanıcı>/diary/films/for/<yıl>/` sayfaları
  (sayfalamayla, 50 satır/sayfa). Film sayfası ve watchlist **istenmez** (watchlist yalnızca ZIP'ten; scrape
  `YearData.watchlist` boş, `watchlist_available=false`). Kullanıcı başına istek ≈ ⌈diary satırı / 50⌉ (148
  satırlık yıl = 3 istek; eski akış ≈ 150). Nazik: tek eşzamanlı istek, istekler arası >= 1,1 sn, dürüst
  User-Agent, 429/5xx'te backoff (3 deneme, `Retry-After` en çok 60 sn). 403 ya da Cloudflare challenge →
  import `failed`, `letterboxd_blocked` + devre kesici (aşağıda).
- **ZipSource** (`app/sources/zipsource.py`): Letterboxd export ZIP'i. Yalnızca `diary.csv`, `ratings.csv`,
  `reviews.csv`, `watched.csv`, `watchlist.csv`, `likes/films.csv`, `profile.csv` okunur. 20 MB yükleme sınırı,
  en çok 50 dosya, açılmış toplam 100 MB, dosya başına 50 MB (başlıktaki boyuta güvenilmez, okunan bayt da
  sınırlanır). ZIP diske/DB'ye yazılmaz; işlenene kadar yalnızca bellekte tutulur (restart'ta kaybolur →
  `zip_lost`).
- İkisi de `app.domain.Source` arayüzünü uygular ve aynı normalize veri sınıflarını döndürür; `app/importer.py`
  kaynağı bilmez. İleride `ApiSource` aynı arayüzle eklenir.

### Sahiplik modeli (scrape ve ZIP birbirinden bağımsızdır)

- **Scrape verisi**: herkese açık, kullanıcı adıyla anahtarlı (`profiles`). Herkes yeniden import edebilir;
  aynı profil+yıl yeniden alınırsa eski scrape satırları silinip yenisi tek transaction'da yazılır (idempotent).
- **ZIP verisi**: kullanıcı adına **bağlanmaz**. Her yükleme kendi `snapshots` kaydını alır; id
  `secrets.token_urlsafe(24)` (192 bit, 32 karakter), `owner_token` `token_urlsafe(32)` (256 bit). Token yalnızca
  `POST /imports/zip` yanıtında bir kez döner, DB'de SHA-256 özeti tutulur. `profile.csv`'deki ad yalnızca
  görüntü içindir (`snapshots.display_username`); hiçbir profile/scrape verisine dokunulmaz. ZIP ile scrape
  arasında birleştirme/öncelik yoktur.
- Başarısız ZIP importunun snapshot'ı silinir (import kaydı hata için kalır).

### Scrape'i kapatma (`SCRAPE_ENABLED`)

`SCRAPE_ENABLED=false` (varsayılan `true`): `POST /imports/scrape` Letterboxd'a ve hız sınırına hiç dokunmadan 503 `{"detail": {"code": "scrape_disabled"}}` döner; bekleyen scrape işleri worker tarafından çalıştırılmaz, `failed`/`scrape_disabled` olarak sonlandırılır; ZIP yolu etkilenmez. `GET /config` → `{"scrape_enabled": bool}` (arayüz açılışta okur; okunamazsa arayüz ZIP'i varsayılan yapar). `LETTERBOXD_HOURLY_BUDGET` en az 1 olmalıdır (0 geçersizdir, açılışta hata verir): bütçe "hiç istek yok" anlamına gelmez, bunun için bu bayrak kullanılır.

### Letterboxd istek bütçesi, tazelik, devre kesici (`app/budget.py`)

- **Tazelik**: aynı kullanıcı+yıl için son `SCRAPE_FRESH_HOURS` (varsayılan 12) içinde başarılı scrape varsa
  `POST /imports/scrape` yeni iş açmaz; o importu `reused: true` ile döner (`finished_at` ne zaman alındığını
  söyler). Bekleyen/çalışan iş varsa o döner (çift tıklama).
- **Saatlik bütçe**: Letterboxd'a giden **her** HTTP isteği (scrape, `boxd.it`, film sayfası; backoff
  denemeleri dahil) `letterboxd_requests` tablosuna yazılır; kayan 1 saatte en çok `LETTERBOXD_HOURLY_BUDGET`
  (varsayılan 120; gözlenen engel ~450/saat) istek. Sayaç DB'de olduğundan restart sıfırlamaz. İş başlarken
  tahmini istek (önceki alımın girdi sayısı/50, yoksa 2) kalan bütçeden büyükse iş `pending` kalır, sıradaki
  uygun iş (ZIP) çalışır; iş sırasında bütçe biterse iş baştan `pending`e döner (ek istek atılmaz).
  `ImportStatus`: `queue_position`, `estimated_wait_seconds`, `wait_reason` (`budget`|`breaker`).
- **Devre kesici**: `letterboxd_blocked` görülünce `LETTERBOXD_BREAKER_MINUTES` (30) dk hiçbir Letterboxd
  isteği atılmaz (`service_state.letterboxd_blocked_until`, restart'ta korunur). Bekleyen scrape işleri
  `wait_reason=breaker` + `blocked_until` gösterir; ZIP işleri Letterboxd'suz (cache + TMDB araması) sürer.

### Film kimliği, TMDB

- `films.letterboxd_slug` birincil anahtardır; filmler kullanıcılar arasında ortak cache'tir.
- **Scrape'te** film kimliği şu sırayla bulunur (Letterboxd'a istek yok): (1) cache'te slug → `tmdb_id`,
  (2) cache'te başlık+yıl (tek ve gerçek eşleşme), (3) TMDB araması (başlık+yıl). Başlık `h2.primaryname a`,
  yıl `td.col-releaseyear`'dan gelir. **Yıl sütunu yoksa** yıl `None` olur; yıl'sız aramanın güveni en çok 0,5
  olduğundan film eşleşmez (yanlış filme bağlanmaz). Öneri: böyle satırlar için ZIP yolu kullanılsın (ZIP
  yıl taşır) ya da ileride tek sonuçlu tam başlık eşleşmesi ayrıca kabul edilsin.
- **Eşik**: TMDB aramasıyla eşleşme kabul eşiği **0,7** (`app.tmdb.MIN_SEARCH_CONFIDENCE`; scrape, ZIP ve
  404 fallback'inde aynı). Altı eşleşmez; film `tmdb_id=NULL` kalır ve `YearData.tmdb_unmatched[].tmdb_candidate`
  (`id, title, year, score`) en iyi adayı gösterir (yalnızca inceleme için).
- ZIP'te film `https://boxd.it/<kod>` ile gelir. **ZIP akışı Letterboxd'a HİÇ istek atmaz** (boxd.it çözümü ve film
  sayfası dahil; `SCRAPE_ENABLED`'dan bağımsız, `Worker` ZIP için Letterboxd istemcisi bile kurmaz). Kimlik sırası
  (`ZipSource._resolve`, sayaçlar `ZipSource.stats` ve logda): (0) films cache'inde aynı URI, (a) cache'te başlık+yıl
  (tek ve gerçek eşleşme varsa; cache'teki `tmdb_id` doğrudan alınır), (b) TMDB araması (başlık+yıl;
  `films.tmdb_match='search'`, `tmdb_match_confidence`: başlık+yıl tam = 0,95; yıl ±1 = 0,7; yalnızca başlık =
  0,5; ilk sonuç = 0,4). Güven < 0,7 olan eşleşme kabul edilmez (yanlış film riski). Cache'te bulunmayan film
  `boxd-<kod>` anahtarıyla kalır (slug Letterboxd'dan çözülmez; aynı ZIP tekrar yüklenince URI cache'ten
  eşleşir). Cache çözümü TÜM diary + watchlist filmleri için yapılır (yerel, hızlı; slug'lar bu aşamada
  kesinleşir); TMDB araması ise önce yalnızca **öncelikli yıl** için, kalanı arka planda yapılır (aşağıda).
  `ZIP_LETTERBOXD_RESOLVE=true` (varsayılan `false`) eski davranışı geri getirir: boxd.it ile slug çözümü
  (yalnızca `ZIP_RESOLVE_YEARS` yılları, varsayılan bu yıl ve önceki yıl) + film sayfasından TMDB id'si
  (bütçe/devre kesici izin verirse); bu modda arka plan işi yoktur.
- TMDB enrichment: `tmdb_id` olan ve `tmdb_json`'u olmayan filmler için `/movie/{id}?append_to_response=credits`;
  yalnızca `runtime, genres, production_countries, original_language, popularity, vote_average, vote_count,
  release_date, poster_path, backdrop_path, directors, cast (ilk 10)` (+ `title`, `original_title`) saklanır.
  `TMDB_API_KEY` yoksa bu aşama atlanır. `tmdb_type='tv'` kayıtlar `/tv/{id}` ile çekilir (süre =
  `episode_run_time[0]`, yönetmen = `created_by`). Kimlik TMDB'de 404 dönerse başlık+yıl aramasına düşülür;
  güven >= 0,7 ise id değiştirilir (`tmdb_match='search'`), değilse ölü id temizlenir (film unmatched olur) ve
  en iyi aday saklanır. **404 incelemesi** (2026-12-08): ilk turdaki 147 filmlik 2026 verisinde 26 id (Love,
  Death & Robots 2021 bölümleri, Secret Level 2024 bölümleri ve 3 tek film) `/movie`, `/tv` ve `external_ids`
  için 404 dönüyordu. Bu id'ler TMDB'nin günlük id export'unda (`movie_ids_*`, `adult_movie_ids_*`) da YOK;
  export "geçerli id'lerin listesi"dir. Yani sorun ayrıştırma hatası değil: Letterboxd bu filmlere TMDB'de
  artık var olmayan (silinmiş/birleştirilmiş) kayıt id'si veriyor; TMDB dokümanı silinen/birleştirilen id'nin
  hangi durumu döndüğünü belgelemiyor, dolayısıyla "silindi mi birleşti mi" ayrımı doğrulanamadı. Bölüm
  id'si hipotezi test edildi ve reddedildi (LDR sezonlarının bölüm id'leri bu id'lerle eşleşmiyor).

### Veri modeli (`app/models.py`)

`profiles`, `snapshots`, `imports`, `films` (cache), `diary_entries`, `watchlist_items`, `ratings` (ZIP: tüm
puanlar), `likes` (ZIP: beğenilen filmler), `people` (TMDB kişisi: `tmdb_person_id`, `name`, `profile_path`; ortak cache). Veri tablolarında sahip ya `profile_id` ya `snapshot_id`'dir (CHECK:
ikisinden tam biri dolu). Notlar: scrape'te `diary_entries.liked` **NULL**'dur (anonim diary görünümü
beğeniyi göstermez); ZIP'te `liked` filmin `likes/films.csv`'de olup olmadığıdır. `review_text` yalnızca ZIP'te
dolar. SQLite WAL modunda, `DATA_DIR` (Docker'da `/data` volume'u).

### Arka plan işi

DB'yi kuyruk olarak kullanan tek süreç içi worker (`app/worker.py`), işleri `created_at` sırasıyla yürütür;
başlangıçta `running` kalanlar `pending`e döner. Aşamalar ve yüzdeler (scrape): diary (8–60) → TMDB eşleştirme (65–85) → DB'ye yazma (85) → TMDB
zenginleştirme (90–95) → poster renkleri (95–99) → `done` (100).

**ZIP iki aşamalıdır (Faz 6: hızlı import).**
1. *Öncelikli yıl*: ZIP okuma (2) → cache eşleştirme (5–8) → öncelikli yılın TMDB araması (8–35) → DB'ye yazma
   (40; tüm yıllar, watchlist, ratings, likes tek transaction'da yazılır; eşleşmemiş filmler `boxd-<kod>` satırı
   olarak) → o yılın TMDB ayrıntıları (45–70) → o yılın poster renkleri (70–98). Bitince `ImportStatus.ready_year`
   dolar, `progress=99`, `stage_code=background`; **story bu noktada açılabilir** (`status` hâlâ `running`).
   Öncelikli yıl: `POST /imports/zip`'e verilen `year` (form alanı, isteğe bağlı) ZIP'te varsa o, yoksa diary'deki
   en son yıl.
2. *Arka plan*: diğer yıllar (en son izlenenden başlayarak) + watchlist, en çok 2000 film, 25'lik parçalar
   halinde: TMDB araması → ayrıntı → poster rengi. `background_progress` (0–100) her parçadan sonra güncellenir;
   hepsi bitince `status=done`, `progress=100`. Parçalar arasında worker bekleyen import olup olmadığına bakar:
   **yeni import her zaman arka plan işinden önce çalışır** (en çok bir parça, birkaç sn bekler); bekleyen import
   yokken arka plan sürer. Arka plan hatası importu başarısız yapmaz (veri öncelikli yıl için zaten yazılmıştır,
   `done` olur). Restart'ta arka planı kaybolan ama `ready_year`'ı olan ZIP işi `done` sayılır (kalan yılların
   TMDB zenginleştirmesi eksik kalabilir; film aynı ZIP tekrar yüklenince tamamlanır).
   Story'nin `GET .../stats` ve `GET .../years/{yıl}` uçları arka plan sürerken de çalışır; eksik poster/renk
   alanları geldikçe dolar, istemci stats'ı yeniden çeker. `done` olunca stats `import_id`'ye göre önbelleğe alınır
   (arka plan sürerken önbelleğe alınmaz).

**TMDB eşzamanlılığı.** TMDB aramaları, ayrıntı istekleri, poster indirme ve renk analizi `TMDB_CONCURRENCY`
(varsayılan 8) iş parçacıklı havuzda koşar (`app/pool.py`); iş parçacıkları yalnızca ağ/CPU işi yapar, DB
yazımı sonuçlar geldikçe ana iş parçacığında 25'lik gruplar halinde yapılır (SQLite WAL + `busy_timeout=5000`).
`TmdbClient` iş parçacığı güvenlidir: `TMDB_DELAY` (0,1 sn) her iş parçacığının isteğinden önceki bekleyiştir
(global kilit değil; 8 × ~10 istek/sn TMDB'nin ~50/sn sınırının altında kalır). `429` gelirse `Retry-After`
(en çok 30 sn) **tüm iş parçacıkları** için ortak soğuma olarak beklenir ve istek yeniden denenir (en çok 4 deneme).
`TMDB_CONCURRENCY=1` eski sıralı davranışı verir.

**Ölçüm.** Aşama süreleri logda (`"import aşaması"`, yalnızca saniye ve sayı) ve `Worker.timings` içindedir.
`uv run python scripts/olc_import.py <zip> [yıl] [--conc N]` gerçek TMDB ile (geçici DB/poster dizini, soğuk
cache, `TMDB_API_KEY` ortamdan, Letterboxd'a istek yok) aşama tablosu basar; `uv run python
scripts/benchmark_import.py [film] [gecikme_ms]` sahte gecikmeli TMDB ile `TMDB_CONCURRENCY=1` ve `8`'i
karşılaştırır (150 film, 80 ms: öncelikli yıl hazır 38,6 sn → 5,4 sn; tümü bitti 69,6 sn → 10,5 sn).

**Sunucu kullanıcıya gösterilecek metin üretmez**; her şey makine kodudur, çevirisi arayüzdedir (`finalcut/src/metinler.ts`, en + tr).

Hata kodları (`imports.error_code`, `ImportStatus.error_code`): `profile_not_found`, `profile_private`, `year_empty`, `letterboxd_blocked`,
`letterboxd_rate_limited`, `letterboxd_unavailable` (bütçe/devre kesici hata değil, erteleme: iş `pending` kalır), `zip_invalid`, `zip_too_large`, `diary_empty` (ZIP'te tarihli günlük kaydı yok), `zip_lost`, `snapshot_deleted`, `internal_error`. HTTP hata gövdesi `{"detail": {"code": "..."}}`: `profile_not_found`, `import_not_found`, `snapshot_not_found`, `year_no_data`, `owner_token_required`, `owner_token_invalid`, `zip_invalid`, `zip_too_large`, `rate_limited` (+ `Retry-After`); doğrulama hatası FastAPI'nin standart `422`'sidir.

Aşama kodları (`ImportStatus.stage_code` + `stage_current`/`stage_total`): `queued`, `starting`, `waiting_letterboxd`, `diary_page` (current = sayfa), `tmdb_match`, `tmdb_enrich`, `tmdb_skipped`, `writing`, `zip_reading`, `zip_match` (cache eşleştirme), `zip_links` / `film_pages` (yalnızca `ZIP_LETTERBOXD_RESOLVE=true`), `zip_search`, `poster_colors`, `background` (ZIP: öncelikli yıl hazır, arka plan sürüyor; `stage_current`/`stage_total` = biten/toplam parça), `done`, `failed`.

## Lansman sertleştirmesi (Faz 5)

### Healthcheck ve arka plan işi (API'yi kilitlememe)

- `GET /health` **async** ve anlıktır: DB'ye de worker'a da dokunmaz, iş parçacığı havuzunu beklemez.
  `GET /ready` DB'ye `SELECT 1` atar (izleme/elle; healthcheck onu kullanmaz).
- `python -m app.healthcheck` artık `app.config`'i (pydantic-settings) import etmez: soğuk Python başlangıcı
  0,5 CPU sınırı altında ~2 sn'den ~0,6 sn'ye indi (ölçüm: aşağıdaki tablo). Port `PORT` ortam değişkeninden (varsayılan 8000).
- Kişi backfill'i (`maybe_backfill_people`): açılıştan sonra `PEOPLE_BACKFILL_INITIAL_DELAY_SECONDS` (60) sn
  beklenir; parti `PEOPLE_BACKFILL_BATCH` (25); havuz `PEOPLE_BACKFILL_WORKERS` (2) iş parçacığı (importlar
  `TMDB_CONCURRENCY` kullanmaya devam eder); ilerleyen turlar arası `PEOPLE_BACKFILL_PAUSE_SECONDS` (20) sn.
  Yazma transaction'ları 10 film ile sınırlıdır (`_YAZMA_PARTISI`). Yeni import görünce backfill zaten bırakır.
- Compose healthcheck'inde `start_period: 60s` (Dockerfile'da da) — gerçek çözüm değil, soğuk açılış payı.
- OG çizimi aynı anda en çok 2 iş parçacığında (`_og_render` semaforu) yapılır.

### Migration (Alembic)

Şema kaynağı `app/models.py`; değişiklik = yeni migration (`app/migrations/versions/`). Alembic yapılandırması
kodla verilir (`app/migrate.py`; `alembic.ini` yok), SQLite için batch modu açıktır. Konteyner her açılışta
lifespan'da `upgrade head` çalıştırır: **başarısız olursa uygulama hiç açılmaz, süreç çıkar** (API/worker başlamaz).
Elle: `docker compose exec wrapped python -m app.migrate current|upgrade|stamp|diff|check`.

Yeni migration üretme (yerelde): modelleri değiştir; geçici boş bir DB'yi önceki head'e yükselt ve
`alembic.command.revision(cfg, autogenerate=True, rev_id=...)` çağır (`cfg` = `app.migrate._config(connection)`; Faz 5'te `0002`/`0003` böyle üretildi).
Revizyon dosyasını gözden geçir; `app/migrations/versions` ruff'tan hariçtir.

Revizyonlar: `0001` baseline (Faz 5 öncesi canlı şema), `0002` `diary_entries.review_text` kaldırılır (yorum metni
artık hiç saklanmaz), `0003` `import_daily` (günlük sayaçlar).

**Canlı DB'yi damgalama (bir kerelik; canlı DB zaten 0001 şemasındadır).** Damgasız (tabloları var,
`alembic_version`'ı yok) DB'de `upgrade` bilerek `table ... already exists` ile düşer: veri riske girmez, önce `stamp` gerekir.
VPS'te, `infra/apps/wrapped` klasöründe:

1. Yedek: `docker compose exec wrapped python -c "import sqlite3;sqlite3.connect('/data/app.db').backup(sqlite3.connect('/data/oncesi.sqlite'))"`
   (ya da `sudo ../../backup/backup.sh`).
2. Yeni image'ı çek ama **başlatma**: `docker compose pull`. Eski konteyner çalışırken `docker compose run --rm --no-deps wrapped python -m app.migrate diff`
   (yalnızca okur): beklenen çıktı tam olarak `remove_column ... 'diary_entries', Column('review_text'...)` ve `import_daily` tablosunun eklenmesi;
   başka fark çıkarsa DUR (baseline canlı şemadan farklı demektir).
3. `docker compose down`, sonra `docker compose run --rm --no-deps wrapped python -m app.migrate stamp` (sadece `alembic_version` tablosunu `0001` olarak ekler; veriye dokunmaz) → çıktı `current=0001 head=0003`.
4. `docker compose up -d`: açılışta `0002` (review_text sütunu kalkar, tablo yeniden kurulur) ve `0003` uygulanır. `docker compose logs wrapped | head` içinde `Running upgrade 0001 -> 0002`, `0002 -> 0003` görünür.
5. Doğrula: `docker compose exec wrapped python -m app.migrate check; echo $?` → `0`; `/ready` → `{"status":"ready"}`.
6. İsteğe bağlı: silinen yorum metninin dosyadan da gitmesi için `docker compose exec wrapped python -c "import sqlite3;sqlite3.connect('/data/app.db').execute('VACUUM')"` (gevşek sayfaları temizler; çalışırken kısa kilit alır, gece yap).

Geri alma: `oncesi.sqlite` dosyasını `app.db` yap (konteyner durmuşken). Taze kurulumda (boş volume) hiçbir adım gerekmez: `upgrade` her şeyi kurar.

Testler (`tests/test_migrate.py`): boş DB `upgrade head` ⇒ `compare_metadata` boş (şema == modeller); damgasız DB
`upgrade`'de düşer; `stamp 0001` + `upgrade` ⇒ satırlar korunur, `review_text` gider.

### ZIP kuyruğu ve bellek

ZIP baytları diske yazılmaz: kabul edilen her ZIP işlenmeye başlayana kadar `Worker._payloads`'ta (bellek) bekler
(≤ `ZIP_MAX_BYTES` = 20 MB). Sınır yoktu; `ZIP_QUEUE_MAX` (8) bekleyen ZIP'e ulaşılınca `POST /imports/zip`
**503** `{"detail":{"code":"busy"}}` + `Retry-After: 120` döner (arayüz `hata_busy`: "Final Cut is busy right now. Please try again in a few minutes." / TR karşılığı). Gövde okunmadan reddedilir.
Alternatif (geçici dosya) seçilmedi: RAM tavanı sınırla zaten kontrol altında, restart'ta kaybolma davranışı (`zip_lost`) değişmez. 
**Yük ölçümü (yerel Docker, `--cpus 0.5 --memory 384m`, sahte TMDB, named volume).** 30 eşzamanlı ZIP (300 film) + 150 snapshot, sonra 300 eşzamanlı istek (100 stats + 100 farklı OG + 100 poster):

| | önce | sonra |
| --- | --- | --- |
| 30 ZIP | 28 kabul (kuyruk sınırsız), bellek tepesi 277 MiB | 9 kabul, 21 × 503 `busy`; bellek tepesi 237 MiB |
| 300 istek | `/health` 10 sn zaman aşımı, konteyner `unhealthy`, istekler 500/zaman aşımı | 600/600 `200`; `/health` p50 22 ms, p95 185 ms |
| stats / OG / poster (soğuk) p95 | zaman aşımı | 11,7 sn / 13,5 sn / 11,8 sn (0,5 CPU'da 300 eşzamanlı: sıra bekleme) |
| ılık (aynı linkler) p95 | zaman aşımı | 6,7 sn / 6,7 sn / 6,4 sn |

Kök neden: anyio iş parçacığı havuzu (40) dolunca yield'li `get_session` bağımlılıklarının kapanışı iş parçacığı bulamıyor; bağlantılar bırakılamıyor, havuz tükeniyor, `/health` (eski hâli senkron) da aynı havuzda sıraya giriyordu. Çözüm: eşzamanlı istek sınırı 20 (`_istek_siniri`; `/health`,`/ready` hariç), bağlantı havuzu 64, `/health` async. Dikkat: Docker Desktop'ta SQLite'ı Windows bind-mount'ta çalıştırmak WAL'da sahte `unable to open database file` hataları üretir; ölçümde named volume kullan.

### OG önbelleği

Bellek önbelleği (128 girişte tümünü sil) yerine **disk**: `POSTER_DIR/og/*.png` (poster volume'u; yedeksiz, silinirse yeniden üretilir).
Anahtar (tür, id, yıl, dil) + import id'si; aynı anahtarın eski import'u dosyayla birlikte silinir; dosya sayısı `OG_CACHE_MAX_FILES`'i (1500) aşınca en eski (kullanım zamanı) silinir; snapshot silinince dosyaları da silinir (`app/og_cache.py`).

### Saklama süresi ve gizlilik

- `SNAPSHOT_RETENTION_DAYS` (120): worker günde bir (açılıştan ~5 dk sonra ilk tur) bundan eski snapshot'ları ve bağlı
  satırları (günlük, watchlist, rating, like, import) 20'lik partilerle siler (`Worker.maybe_retention`). `films`/`people` (TMDB önbelleği) kişisel veri değildir, kalır.
- **Yorum metni** (`review_text`) hiçbir slaytta ya da API'de kullanılmıyordu (yalnızca `has_review` bayrağı): artık ZIP'ten
  okunmaz, saklanmaz, API'de dönmez; `0002` mevcut metinleri siler. `reviews.csv` yalnızca "hangi kayıtta yorum var" için anahtar olarak okunur.
- Arayüz: ana sayfada iki dilli "Your data / Verin" bölümü (ne saklanır, ne kadar, kim görür, nasıl silinir); kapanış slaytında (yalnızca silme anahtarı o tarayıcıdaysa) "Delete my data" bağlantısı ham veri sayfasındaki silme düğmesine götürür.

### Gözlemlenebilirlik

- Her import sonunda tek JSON satır (`message: "import ozeti"`): `import_id`, `kind`, `duration_s` (ZIP'te öncelikli yıl hazır olana kadar), `films`, `result` (`ok|failed`), `error_code`, `tmdb_requests` (arka plan parçaları hariç). Kullanıcı adı ya da dosya adı **asla** yazılmaz.
- Günlük sayaçlar `import_daily` tablosunda (kişisel veri yok; snapshot silinse de kalır). `python -m app.summary` (sunucu içinden, ağsız) ya da `GET /stats/summary` (yalnızca `STATS_TOKEN` doluysa; `Authorization: Bearer <token>`; boşsa 404) bugün/toplam import, başarılı/başarısız, ortalama süre, film sayısı döner.
- Edge önbelleği: `/posters/*`, `/people/*` → `Cache-Control: public, max-age=2592000, stale-while-revalidate=86400` + ETag; `/og/*` → `public, max-age=3600, stale-while-revalidate=86400` (varsayılan OG 1 gün). Cloudflare, uzantısı `.jpg`/`.png` olan yolları varsayılan olarak önbelleğe alır; bkz. rapordaki kontrol ve (gerekirse) Cache Rule adımları.

## API

CORS yalnızca `https://finalcut.gokturkfulser.com` (+ yerel dev origin'leri; `CORS_ORIGINS`). İçe aktarma uçlarında IP
başına 10 istek / 10 dk (`CF-Connecting-IP`, yoksa `X-Forwarded-For`; bellekte, tek süreç).

| Uç | Açıklama |
| --- | --- |
| `POST /imports/scrape` `{"username","year"}` | `202` + `ImportStatus` (`pending`). Aynı kullanıcı+yıl için bekleyen iş varsa onu döndürür |
| `POST /imports/zip` (multipart `file`, isteğe bağlı `year`) | `202` + `ImportStatus` + `owner_token`; `400` ZIP değil, `413` > 20 MB, `503 busy` bekleyen ZIP sayısı `ZIP_QUEUE_MAX`'ta (+ `Retry-After`). `year`: önce hazırlanacak yıl (yoksa ZIP'teki en son yıl) |
| `GET /imports/{id}` | `ImportStatus` (ZIP'te `snapshot_id` dolu; `owner_token` içermez) |
| `GET /profiles/{username}/years/{year}` | Scrape verisi, `YearData`; yoksa `404` |
| `GET /snapshots/{id}/years/{year}` | ZIP verisi, `YearData` (aynı şema); id'yi bilen herkes okur (link paylaşımı) |
| `GET /profiles/{username}/years/{year}/stats` | `Stats` (aşağıda); veri yoksa `404 year_no_data` |
| `GET /snapshots/{id}/years/{year}/stats` | Aynı `Stats`, ZIP verisinden (veri yoksa `404`: `profile_not_found` / `snapshot_not_found` / `year_no_data`) |
| `DELETE /snapshots/{id}` | `Authorization: Bearer <owner_token>`; `204`; token yok/biçim hatalı `401`, yanlış `403`, id yok `404` |
| `GET /posters/{tmdb_id}/{boyut}.jpg` | Poster (aşağıda "Poster, renk") |
| `GET /people/{tmdb_person_id}/w185.jpg` | Kişi portresi (aşağıda "Kişi verisi ve portreler"); `404 person_not_found` |
| `GET /health` | `{"status":"ok",...}`; async, DB/worker'a dokunmaz (healthcheck bunu kullanır) |
| `GET /ready` | DB `SELECT 1`; `503 db_unavailable` |
| `GET /stats/summary` | `Authorization: Bearer $STATS_TOKEN`; token boşsa `404`. Bugün/toplam import sayaçları (bkz. Faz 5 "Gözlemlenebilirlik") |

`ImportStatus`: `id, kind, year, username, snapshot_id, status (pending|running|done|failed), progress (0-100), stage_code,
stage_current, stage_total, error_code, created_at, finished_at` (+ kuyruk alanları) + **`ready_year`** (yalnızca ZIP: bu
yıl için veri hazır, story açılabilir; `status` hâlâ `running` olabilir) ve **`background_progress`** (0–100; kalan yıllar +
watchlist; ZIP dışında `null`). İstemci akışı: `ready_year` dolunca story'ye geçer, `done` olana kadar `background_progress`
ile ilerler (ya da hiç beklemez); `failed` ise hata gösterir.

### İstatistik motoru (`app/stats/`, Faz 2)

Saf fonksiyonlar: girdi `YearData`, çıktı pydantic `Stats` (`stats/modeller.py`); her metrik ayrı modül + `tests/test_stats.py`.
**Tüm eşikler yalnızca `stats/ayarlar.py`'dedir.** Çıktıda kullanıcıya gösterilecek metin yoktur: yalnızca sayı ve anahtar
(`toplam_sure.comparisons[].key`, `obscurity.label`, ülke alpha-2, dil ISO 639-1, tür adı TMDB İngilizcesi). Veri yetersizse
metrik `null` döner; hesaba katılmayan kayıtlar her metrikte `excluded` sayılarıyla raporlanır. Eşitlikler kuralla ve
deterministik bozulur (önce ölçüt, sonra beğeni / TMDB farkı / en erken izleme tarihi / slug). Film bazlı metriklerde bir film
bir kez sayılır (puan = puanlı kayıtların ortalaması, beğeni = herhangi biri, tarih = ilk izleme); heatmap/süre/hafta/maraton
günlük kaydına dayanır (yeniden izlemeler dahil).

Sonuç `Stats` bellekte `(kaynak, anahtar, yıl) → (import_id, Stats)` olarak önbelleğe alınır; yeni bir import o kaynak için
başka `import_id` üretince önbellek geçersizleşir, snapshot silinince düşürülür (süreç yeniden başlayınca da boşalır).

**Kısa film:** `runtime < KISA_ESIK_DK` (40 dk) = kısa, değilse uzun; runtime yoksa "bilinmiyor" (ne kısa ne uzun). Heatmap, toplam film sayısı ve toplam süre kısaları dahil sayar. Maraton günü sayısı, en yoğun gün ve en yoğun hafta yalnızca **uzun** filmleri sayar; kısa ve bilinmeyen sayıları ayrıca döner (`short_count`, `unknown_count`).

| Metrik | Tanım (eşikler `ayarlar.py`) |
| --- | --- |
| `heatmap` | yılın her günü film sayısı (kısalar dahil); ≥ `HEATMAP_MIN_KAYIT` kayıt. `busiest_day`: en çok **uzun** film; eşitlikte toplam kayıt, sonra erken tarih; `count/long_count/short_count/unknown_count` |
| `en_uzun_seri` | art arda günlük en uzun seri; ≥ `SERI_MIN_GUN` gün |
| `en_yogun_hafta` | yalnızca izleme yılındaki kayıtlarla ISO haftası; en çok uzun film (eşitlikte toplam kayıt, sonra erken hafta); ≥ `HAFTA_MIN_FILM` uzun film. `start`/`end` yıl içine kırpılır, `week_start` ISO Pazartesi; kısa/bilinmeyen sayıları ayrı, her filmde `duration` (long/short/unknown) |
| `maraton_gunleri` | günün bilinen runtime toplamı ≥ `MARATON_MIN_DAKIKA` (300, kısalar dahil) **veya** o gün ≥ `MARATON_MIN_FILM` (3) **uzun** film; kısalar ve runtime'ı bilinmeyenler sayı koşulunu şişirmez; en büyük: toplam süre → film sayısı → erken tarih |
| `kisa_filmler` | kısa kayıt sayısı (rewatch dahil) ve dakika (yalnızca bilinen runtime). **Seri taraması runtime'ı bilinmeyen kayıtlar dahil tüm kayıtlarda** (bilinen uzun film seri sayılmaz): başlık öneki ("X: ..." / "X - ...", tire kelime içinde değil) ≥ `KISA_SERI_MIN_KAYIT` farklı filmde varsa seridir; `series` en büyük, `second_series` ikinci; `unknown_episodes` = serilerdeki süresiz bölüm (dakikaya girmez). Bulgu: ≥ `KISA_MIN_FILM` kısa kayıt **ya da** bir seri; yoksa `null`; `excluded.no_runtime` |
| `toplam_sure` | süreler toplamı (≥ `TOPLAM_MIN_DAKIKA`); `KARSILASTIRMALAR` (TMDB süreleri) içinde toplamı aşmayan en uzunu `featured` |
| `mevsimsellik` | ay × tür lift (= ayda tür payı / yıl geneli tür payı); türü bilinen ≥ `MEVSIM_MIN_KAYIT` kayıt, ayda ≥ `MEVSIM_AYDA_MIN_FILM` film, lift ≥ `MEVSIM_MIN_LIFT`, en çok `MEVSIM_MAX_BULGU` bulgu |
| `hot_take` | fark = puan × 2 − `vote_average` (yalnızca `vote_count` ≥ `HOT_MIN_OY`); endeks = ort. \|fark\| / `HOT_TAM_FARK` × 100 (üst sınır 100); ≥ `HOT_MIN_FILM` film; `sevdigin_kotu_film` (puan yüksek, TMDB düşük), `begenmedigin_klasik` (`vote_average` ≥ `KLASIK_MIN_ORTALAMA`, `vote_count` ≥ `KLASIK_MIN_OY`, puan düşük). `begenmedigin_tur`: film yaşı (izleme yılı − çıkış yılı) ≥ `KLASIK_MIN_YAS` (15) ise `classic`, değilse (ya da çıkış tarihi yoksa) `crowd_favorite` |
| `obscurity` | medyan log10(`vote_count`): ≥ `OBS_MAINSTREAM_LOG` → `mainstream`, < `OBS_NICHE_LOG` → `niche`, arası `balanced`; en az oylu film; ≥ `OBS_MIN_FILM` |
| `sinema_yasi` | medyan (izleme yılı − çıkış yılı); `cerceve`: medyan < `SINEMA_GUNCEL_ESIK` (5) → `guncel` (`recent_share`/`recent_films`: yaş < `SINEMA_GUNCEL_YIL`, `current_year_films`, en eski film), değilse `yas` ("`SINEMA_VIZYON_YASI` yaşında izleyen biri bugün kaç yaşında" = `hypothetical_age`); on yıllar; en eski/en yeni; ≥ `SINEMA_MIN_FILM` |
| `ulkeler`, `diller` | `production_countries` (ISO 3166-1 alpha-2; ortak yapım her ülkeye), `original_language` (ISO 639-1); ≥ `ULKE_MIN_FILM` |
| `kisiler` | `yonetmen` / `oyuncu` (`Kisi`: `name, films, rated_films, avg_rating, film_refs[], person_id, has_portrait`) ve `yonetmen_diger` / `oyuncu_diger` (sıralamada 2. ve 3.; `KisiOzet`: `name, films, person_id, has_portrait`). Sıra: en çok film → ort. puan → ad; her kişi için ≥ `ODUL_KISI_MIN_FILM` film (eşik altı 2./3. kişi listeye girmez, liste boş kalabilir); oyuncu yalnızca billing ilk `OYUNCU_BILLING` (ödül değildir). Gruplama TMDB kişi id'siyle (aynı ad iki kişi olabilir); id'siz eski veride ada düşer, aynı adlı tek bir id biliniyorsa id'siz kayıt ona katılır. `film_refs` kişinin yıldaki tüm filmleri (izleme sırasıyla; `poster_id` ile). `has_portrait` true ise `GET /people/{person_id}/w185.jpg` |
| `favoriler` | yılın en çok `FAVORI_MAX` (5) favorisi: puanlı ve afişli filmler, film başına tek kayıt (en yüksek puanlı, eşitlikte en son izleme). Sıra: puan ↓ → beğenilmiş önce → \|`diff`\| ↓ (farkı olmayan sona) → erken izleme → slug; < `FAVORI_MIN` (3) uygun film ise `null`. `films[]`: `FilmRef` + `rating`, `liked` (null = bilinmiyor), `diff` (= puan × 2 − `vote_average`, yalnızca `vote_count` ≥ `HOT_MIN_OY`, yoksa `null`), `watched_date` |
| `yil_cikanlar` | `films` (en çok `CIKANLAR_MAX` = 10, `favoriler` ile aynı öğe ve sıralama) ve `rated`: yalnızca o yıl **çıkan** (Letterboxd yılı, yoksa TMDB tarihi) ve puanlanan filmler; alt puan ve afiş şartı yok. Puanlı film < `CIKANLAR_MIN` (5) ise `null` |
| `jenerik` | kapanış jeneriği: yıldaki benzersiz filmlere göre en çok `JENERIK_MAX` (12) yönetmen ve oyuncu (`directors[]`, `cast[]`: `{name, films}`; film sayısı ↓, ad ↑; oyuncu yalnızca billing ilk `OYUNCU_BILLING`); ikisi de boşsa `null`. Ülkeler `ulkeler`'dedir |
| `oduller` | yalnızca filmler. **Sabit sırayla dağıtılır, bir film en fazla bir ödül alır** (alan film sonrakilerde atlanır, sıradaki aday seçilir): `yilin_filmi` (en yüksek puan → beğeni → TMDB farkı → erken izleme), `hayal_kirikligi` (en büyük negatif fark, ≥ `HOT_NOTABLE_FARK`; `begenmedigin_klasik` filmi atlanır), `en_uzun_yolculuk`, `en_eski`, `en_kisa` (**yalnızca uzun filmler** arasında; `excluded.short_films` kısa sayısı) |

### Poster, renk (Faz 3)

**Poster cache.** `poster_colors` aşaması (`app/importer.py`, TMDB zenginleştirmeden sonra; progress `poster_colors`) posteri bilinen ve rengi çıkarılmamış her film için w185 posteri `https://image.tmdb.org/t/p/w185/...` adresinden indirir, `POSTER_DIR/<boyut>/<tmdb_id>.jpg` olarak saklar (Docker'da `/posters`) ve Pillow ile rengi `films` tablosuna yazar (`poster_dominant`, `poster_palette` [3 hex], `poster_hue`, `poster_lightness`, `poster_saturation`, `poster_gray`, `poster_colors_at`). Film başına bir kez (cache ortaktır); indirilemeyen film sonraki importta yeniden denenir. Şema değişiklikleri Alembic migration'larıyla yapılır (bkz. "Migration (Alembic)").

**Neden ayrı volume ve neden yedeksiz:** posterler TMDB'den her an yeniden indirilebilir, kaynağı biz değiliz; yedek bucket'ına koymak maliyet ve TMDB'nin cache süresi kuralıyla çelişir (aşağıya bakın). Bu yüzden `wrapped-posters` volume'u `/posters`'a bağlanır ve `com.gokturkfulser.backup` etiketi **yoktur** (SQLite verisi `wrapped-data`'dadır ve yedeklenir). Konteyner `read_only` kalır; yazılabilir yalnızca `/data`, `/posters`, `/tmp`. Poster cache'i repoya girmez.

**Uç:** `GET /posters/{tmdb_id}/{boyut}.jpg` (`boyut` = `w92` | `w185` | `w500`; `w500` yalnızca finalcut'ın PNG/video dışa aktarımındaki büyük posterler içindir, ilk istekte indirilir). Cache'ten, yoksa CDN'den indirip cache'leyerek sunar; **yalnızca DB'de `poster_path`'i bilinen `tmdb_id`'ler** (açık proxy değil; `poster_path` ayrıca `/<ad>.jpg` biçimine uymalı). `Cache-Control: public, max-age=2592000, stale-while-revalidate=86400`, `ETag` (içeriğin SHA-256 özeti; `If-None-Match` → 304). CORS: finalcut origin'i `CORS_ORIGINS` listesindedir (Faz 4 canvas dışa aktarımı için `crossorigin="anonymous"` görsel yüklenebilir). Yoksa/indirilemezse 404 `poster_not_found`.

**TMDB şartları** (kaynak: <https://www.themoviedb.org/api-terms-of-use>, güncelleme 20 Ekim 2023; logo: <https://www.themoviedb.org/about/logos-attribution>; görsel boyutları: <https://developer.themoviedb.org/reference/configuration-details>; 2026-12-08'de okundu):
- **Atıf (bölüm 3, lisans koşulu):** TMDB logosu kullanılmalı ve uygulamanın kendi işaretinden **daha az belirgin** olmalı; ayrıca "This [website, ...] uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB." bildirimi uygulamada belirgin biçimde yer almalı. Uygulama: lab'da `src/atif.ts` (`tmdb-logo.svg` = TMDB'nin "Primary short" logosu + bildirim; Türkçede çeviri + resmî İngilizce cümle), kapanış slaytında ve form sayfasında.
- **Cache (bölüm 1.C):** TMDB'den alınan hiçbir bilgi **6 aydan uzun cache'lenmez**. Görseller bu kurala dahil sayıldı: `POSTER_CACHE_DAYS` (varsayılan 150 gün) dolan poster yeniden indirilir (indirilemezse bayat kopya sunulmaz). **TMDB verisi yenileme (Faz 3.1):** worker boştayken günde bir (`TMDB_REFRESH_INTERVAL_HOURS`=24) düşük öncelikli iş koşar (`Worker.maybe_refresh`, `importer.refresh_stale_tmdb`): `tmdb_fetched_at` değeri `TMDB_REFRESH_DAYS` (150) günden eski ya da hiç olmayan filmler, en eskiden başlayarak en çok `TMDB_REFRESH_BATCH` (200) adet, TMDB istek sınırına uyularak yenilenir; bekleyen/çalışan bir import varsa iş durur (import gecikmez). Poster yolu değişirse poster renkleri sıfırlanır. Yenileme başarısız olursa (404 ve API anahtarı yokluğu dahil) ve veri `TMDB_DELETE_DAYS` (180) günden eskiyse `_tmdb_sil` TMDB alanlarını (`tmdb_json`, `tmdb_fetched_at`, aday alanları, poster alanları) boşaltır; film kaydı ile `tmdb_id`/tür/eşleşme kalır. Aynı iş `POSTER_DIR` altında 180 günden eski poster dosyalarını siler. Testler: `tests/test_posters.py`.
- **Türev yasağı (1.C):** "TMDB içeriğinden türev üretme" yasağı tanımsızdır; posterler kırpılmadan, yalnızca küçültülmeden gösterilir. Renk çıkarımı (istatistik) ve baş harf kutusu gri alandır.
- **Ticari kullanım (bölüm 2)** ayrı yazılı anlaşma ister; proje kişisel ve gelirsizdir, reklam/ücret eklenirse yeniden değerlendirilmeli. AI/ML eğitimi yasaktır (kullanılmıyor).
- Hotlink'e dair açık bir kural yok; yine de görseller kendi servisimizden sunulur (CSP `img-src` yalnızca servis adresi).

**Renk (poster başına, `app/posters.py`):** poster 48×72'ye küçültülür; çok koyu (L < 0.12), çok açık (L > 0.92) ve gri (S < 0.15) pikseller **ağırlıksızdır** (sayılmaz). Kalan pikseller RGB 4 bit/kanal kovalanır; en kalabalık kovanın ortalaması baskın renk, birbirine ≥ 56 RGB uzaklıktaki en kalabalık 3 kova palet. Kalan piksel < %5 ise (siyah-beyaz poster) tüm pikseller sayılır ve `poster_gray = true`. Ton/açıklık/doygunluk baskın renkten (HLS).

**İstatistik (`stats/ayarlar.py` "poster_mozaik", "yilin_paleti"):**
| Metrik | Açıklama |
| --- | --- |
| `poster_mozaik` | yılın benzersiz filmleri, sıralı: renkli (ton dilimi 15°, sonra açıklık), gri/renksiz (poster var), posterisiz; her biri `poster_id` (tmdb_id; yoksa null) + `color`; `with_poster`, `without_poster`; posteri bilinen < `MOZAIK_MIN_POSTER` ise `null` |
| `yilin_paleti` | film başına tek oy (baskın renk, gri olanlar oy vermez); ton 30° × açıklık 2 bant = 24 kova; en çok oy alan 5 kova: kova rengi (üye ortalaması) `hex`, `name` (**renk adı anahtarı**: `RENK_ADLARI`'ndaki ~50 elle seçilmiş renkten CIE Lab'da en yakın; eşitlikte anahtar sırası; küçük harf ascii: `rust`, `straw`, `harbour`, `midnight`, `olive`…; metni arayüz çevirir), `films`, örnek film (baskın rengi ortalamaya en yakın); `voters`, `gray_films`, `without_color`; oy veren < `PALET_MIN_FILM` ya da renk < `PALET_MIN_RENK` ise `null` |

`FilmRef` artık `poster_id` taşır (tmdb_id; posteri yoksa null).

### Link önizleme görselleri (OG, Faz 4)

- `GET /og/profiles/{username}/{year}.png?dil=en|tr` ve `GET /og/snapshots/{id}/{year}.png?dil=en|tr`: 1200×630 PNG (Pillow; `app/og.py`), story'nin dilinde: zemin kullanıcının yılın paletinin en baskın rengi, ön plan/ikincil/vurgu `app/tema.py` ile (finalcut `tema.ts`'in Python karşılığı: küçük metin ≥ 4.5:1, ≥ 24 px ≥ 3:1, yetmezse HSL açıklığı kaydırma, o da yetmezse `#f6f3ec`/`#141210`), kullanıcı adı + yıl, üç dev sayı (film, saat, ülke; ülke yoksa seri günü), altta kenardan kenara spektrum şeridi (mozaiğin tonda sıralı 40 rengi; mozaik yoksa palet), köşede Final Cut. Palet yoksa krem zemin. Ağ yok, poster dosyası okunmaz (yalnızca stats'taki renkler). Etiketler dile göre sabittir ve `og.py`'deki küçük sözlüktedir (sunucunun tek metin ürettiği yer). Snapshot görseli yalnızca o linkin zaten gösterdiği veriyi içerir.
- `GET /og/default.png?dil=`: genel görsel (krem zemin, açılış sayfasının 5 renkli bandı). Profil/snapshot/yıl yoksa ya da veri yoksa 200 ile genel görsel döner (önizleme kırık görünmez).
- Cache: sonuç, istatistik cache'iyle aynı anahtara (import kimliği) bağlıdır; yeni import ya da snapshot silinmesi görseli geçersiz kılar. `ETag` + `If-None-Match` → 304.
- **Yazı tipleri (`app/fonts/`):** Bricolage Grotesque, OFL (`OFL-BricolageGrotesque.txt`). Pillow'da değişken font eksen ayarı sorun çıkardığı için **statik** dosyalar kullanılır, `set_variation_by_axes` yoktur: `BricolageGrotesque-SemiBold.ttf` (600) ve `BricolageGrotesque-ExtraBold.ttf` (800). Kaynak: upstream deposu `github.com/ateliertriay/bricolage` → `fonts/ttf/BricolageGrotesque96pt-SemiBold.ttf` ve `…96pt-ExtraBold.ttf` (96 pt optik boyut = büyük/başlık boyutu; OG'de metin ≥ 24 px, sayılar 100 px+). Dosyalar adlandırma için yeniden adlandırıldı, içerik değişmedi; sha256 değerleri `tests/test_og.py`'de sabitlenir. Yeniden üretmek gerekirse: o iki dosyayı aynı yoldan indir (ya da değişken dosyadan `uv run --with fonttools python -m fontTools.varLib.instancer "BricolageGrotesque[opsz,wdth,wght].ttf" opsz=96 wdth=100 wght=600 -o BricolageGrotesque-SemiBold.ttf`, 800 için aynısı) ve testteki özetleri güncelle. Türkçe karakterler (ğ ş ı İ ö ü ç) dosyalarda vardır.
- Worker (`finalcut/worker/meta.ts`) `og:image`'ı bu uçlara yönlendirir; dil Worker'a yol önekinden gelir (`/tr/` → `?dil=tr`).

### Kişi verisi ve portreler (Faz 7)

- **Veri:** TMDB `credits`'ten `tmdb_json`'a `director_people` (job=Director; dizide `created_by`) ve `cast_people` (billing ilk 10) eklenir: `[{id, name, profile_path}]`; mevcut `directors`/`cast` ad listeleri aynen kalır. `FilmInfo` (YearData) bunları `director_people`/`cast_people: [{id, name, has_portrait}]` olarak sunar (`profile_path` dışarı çıkmaz). Film zenginleştirilirken, TMDB yenilemesinde ve backfill'de kişiler `people` tablosuna upsert edilir (boş gelen `profile_path` mevcut yolu silmez).
- **Portre ucu:** `GET /people/{tmdb_person_id}/w185.jpg`: yalnızca `people`'da `profile_path`'i bilinen kişiler (açık proxy değil; yol `/<ad>.jpg` biçiminde olmalı), boyut yalnızca `w185` (başka boyut 404), aksi `404 person_not_found`. Poster ucuyla aynı kurallar: `Cache-Control: public, max-age=2592000, stale-while-revalidate=86400`, ETag/304, CORS, disk cache `POSTER_DIR/people/w185/<id>.jpg` (**aynı poster volume'ü, yedeksiz**; compose değişikliği yok), tazelik `POSTER_CACHE_DAYS` (150 < 180), TMDB 6 ay kuralı: günlük bakımda `people/` altındaki 180 günden eski dosyalar ve 180 gündür güncellenmeyen `people` satırları silinir.
- **Backfill (`PEOPLE_BACKFILL_ENABLED`, varsayılan true):** `tmdb_json`'unda `cast_people` anahtarı olmayan (tmdb_id'li) eski filmler için worker boştayken (import/arka plan işi yokken; import görünce bırakır) turda en çok `PEOPLE_BACKFILL_BATCH` (100) filmi `TMDB_CONCURRENCY` havuzuyla TMDB'den yeniden çeker; `tmdb_json` güncellenir (renk/poster sütunları korunur; poster yolu değişirse renkler sıfırlanır), `tmdb_fetched_at` yenilenir. Tur ilerleme kaydettiyse hemen sonraki tur, iş bittiğinde ya da hata durumunda `PEOPLE_BACKFILL_INTERVAL_MINUTES` (5) sonra (eksik yoksa TMDB isteği yok, tek SQL sorgusu). TMDB'de olmayan (404) kayıt boş kişi listeleriyle işaretlenir (yeniden denenmez); geçici hata işaretlenmez, sonraki tur yeniden dener. Elle: `uv run python scripts/backfill_people.py [--dry-run] [--limit N] [--conc N] [--ozet]` (yerel DB; imaja girmez). Kapatmak için `PEOPLE_BACKFILL_ENABLED=false`.
- **Ağ (network) grafiği kaldırıldı:** `stats/ag.py`, `Stats.ag`, `AG_*` ayarları ve testleri silindi (arayüz de kullanmıyor).

### Mozaik sıralaması (Faz 4)

`app/stats/poster_mozaik.py`: baskın rengi düşük doygunluklu olanlar ayrı bir gruba (açıklığa göre), kalanlar 12 ton kovasına (30°'lik dilimler) ayrılır; her kovanın içinde açıklığa göre sıralanır ve kovalar yılan düzeniyle (bir artan, bir azalan) birleştirilir, böylece komşu posterler ton ve açıklıkta yakın kalır. Sabitler `ayarlar.py`'de (`MOZAIK_TON_DILIMI`, `MOZAIK_KOVA`).

### Açık konu: scrape verisini silme

`DELETE /profiles/{username}` **kaldırıldı**: kimlik doğrulaması olmadığı için herkes herkesin verisini silebilirdi.
Scrape verisi zaten herkese açık Letterboxd sayfalarından geldiği için sızıntı değildir; ama silme gerekirse
doğrulamalı bir yol tasarlanmalı (ör. Letterboxd profiline konan tek kullanımlık kod). Ayrıca ZIP snapshot'ları için
saklama süresi/otomatik temizlik ve yükleme başına depolama sınırı (şu an yalnızca IP başına 10 istek / 10 dk) yok.

### `YearData` (sonraki fazın girdisi; pydantic: `app/schemas.py`)

```jsonc
{
  "username": "ornek", "year": 2026,
  "sources": { "diary": "scrape|zip|mixed", "watchlist": "zip|null" },   // scrape'te watchlist null
  "watchlist_available": false,         // scrape kaynaklıysa false: watchlist yalnızca ZIP ile
  "counts": {
    "diary_entries": 147, "unique_films": 140, "rewatches": 0, "reviews": 10, "rated_entries": 140,
    "liked_entries": null,              // scrape'te null (bilinmiyor); ZIP'te sayı
    "total_runtime_minutes": 14520,     // TMDB runtime'ı olan kayıtlar (rewatch dahil)
    "entries_without_runtime": 0,
    "watchlist": 0,                     // scrape'te 0 (watchlist_available=false)
    "rating_distribution": { "0.5": 0, "1.0": 0, "...": 0, "5.0": 0, "unrated": 7 },
    "tmdb_unmatched_films": 0
  },
  "diary": [ {
    "watched_date": "2026-03-10", "logged_date": null,   // logged_date yalnızca ZIP
    "rating": 4.0, "rewatch": false, "liked": null, "has_review": false,
    "review_text": null, "tags": [], "source": "scrape",
    "film": { "slug": "...", "title": "...", "year": 2025, "letterboxd_uri": null,
              "tmdb_id": 1580542, "tmdb_match": "letterboxd|search|null", "tmdb_candidate": null,  // eşleşmeyende {id,title,year,score} "tmdb_match_confidence": null,
              "tmdb_enriched": true, "runtime": 107, "genres": [], "production_countries": [],
              "original_language": "en", "popularity": 0.0, "vote_average": 0.0, "vote_count": 0,
              "release_date": "2025-01-01", "poster_path": "/x.jpg", "backdrop_path": "/y.jpg",
              "directors": [], "cast": [] }
  } ],
  "watchlist": [ { "added_date": null, "source": "zip", "film": { /* FilmInfo */ } } ],  // scrape'te []
  "tmdb_unmatched": [ /* FilmInfo: tmdb_id'si olmayan benzersiz diary filmleri */ ]
}
```

## ZIP kolonları (gerçek export ile doğrulandı, 2026-12-07)

Tahmin edilen kolon adları gerçek export'la birebir tuttu; düzeltme gerekmedi. Okunan dosyalar ve başlıklar:

| Dosya | Kolonlar |
| --- | --- |
| `profile.csv` | Date Joined, Username, Given Name, Family Name, Email Address, Location, Website, Bio, Pronoun, Favorite Films |
| `diary.csv` | Date (kayıt/log tarihi), Name, Year, Letterboxd URI, Rating, Rewatch (`Yes` ya da boş), Tags, Watched Date |
| `ratings.csv` | Date, Name, Year, Letterboxd URI, Rating |
| `reviews.csv` | Date, Name, Year, Letterboxd URI, Rating, Rewatch, Review, Tags, Watched Date |
| `watched.csv`, `watchlist.csv`, `likes/films.csv` | Date, Name, Year, Letterboxd URI |

Gözlemler: `Letterboxd URI` her satırda `boxd.it/<kod>` (slug yok); puanlar `0.5`–`5` (boş = puansız); `Watched Date`
hiçbir diary satırında boş değil. Export ayrıca okunmayan dosyalar içerir: `comments.csv`, `lists/*.csv`, `likes/reviews.csv`,
`likes/lists.csv` ve `deleted/`, `orphaned/` klasörleri. `orphaned/diary.csv` (film bağlantısı kopmuş kayıtlar) bilerek
okunmaz; bu yüzden ZIP diary sayısı o dosyadaki satırları içermez.

## Letterboxd HTML seçicileri (Faz 0'da gerçek sayfalardan doğrulandı, 2026-12-07)

| Veri | Seçici / kaynak |
| --- | --- |
| Diary sayfası | `/<kullanıcı>/diary/films/for/<yıl>/` (+ `page/<N>/`; `/films/diary/for/` buraya yönlenir). 50 satır/sayfa |
| Satır | `tr.diary-entry-row` |
| İzleme tarihi | `td.col-daydate a.daydate[href]` içindeki `/for/YYYY/MM/DD/` |
| Film slug'ı | satırdaki `[data-item-slug]` |
| Başlık / yıl | `h2.primaryname a` / `td.col-releaseyear` |
| Puan | `td.col-rating span.rating` sınıfı `rated-N` (N = yarım yıldız sayısı, 1–10 → N/2); puansız satır `-has-no-rating` |
| Yeniden izleme | `td.col-rewatch` üzerinde `icon-status-off` **yok** ⇒ rewatch. Gerçek bir rewatch satırıyla doğrulandı (ZIP'teki `Rewatch=Yes` kayıtlarından 2025-12'dekinin diary sayfası; 2026'da rewatch yok). Kapalı hâli: `…js-td-rewatch icon-status-off` |
| Yorum var mı | `td.col-review` üzerinde `icon-status-off` yok (içinde `a.icon-review`) |
| Beğeni | Anonim görünümde diary satırında **yok** (`td.col-like` yalnızca sahip görünümünü içerir) ⇒ `liked = NULL` |
| Sayfalama | `.pagination a.next` (son sayfada `span.next`) |
| TMDB id | film sayfasında `<body data-tmdb-id="…" data-tmdb-type="movie">`; yedek: `a[data-track-action=TMDB]` (`themoviedb.org/movie/<id>/`) |
| Watchlist | `/<kullanıcı>/watchlist/` (+ `page/<N>/`), 28 öğe/sayfa; `li.griditem [data-item-slug]`, başlık+yıl `data-item-full-display-name="Başlık (Yıl)"`; eklenme tarihi yok |

Fixture'lar `tests/fixtures/` altında (gerçek HTML'den kısaltılmış; kullanıcı adı, tarihler ve id'ler sentetikle
değiştirilmiş; rewatch satırı gerçektir). `scripts/fixture_uret.py` bunları Faz 0 sayfalarından üretir (rewatch için
`rewatch.html` ister). `scripts/faz0.py` Faz 0 deneme betiğidir (elle çalıştırılır, testlerde kullanılmaz).

## Yerelde çalıştırma (wrapped'a özel)

> `finalcut/.env.example` yalnızca `VITE_` değişkenlerini içerir; **servis anahtarları**
> (`TMDB_API_KEY` vb.) oraya değil `services/wrapped/.env`'e yazılır (Vite yalnızca `VITE_` önekliyi
> tarayıcı paketine gömer, ama yanlış dosyaya yazmak yine de sızıntı riskidir).


```powershell
cd services/wrapped
uv sync
copy .env.example .env      # TMDB_API_KEY'i doldur (isteğe bağlı)
uv run uvicorn app.main:app --reload     # http://127.0.0.1:8000  (veri: ./data, git'e girmez)
```

**Engellenme gözlemi (2026-12-07):** geliştirme makinesinden ~450 istekten (iki tam scrape + ZIP çözümü + Faz 0, yaklaşık bir saat) sonra Letterboxd diary sayfalarına Cloudflare challenge (`cf-mitigated: challenge`, 403) döndürmeye başladı; servis bunu `letterboxd_blocked` olarak doğru işler. Bu yüzden Faz 1.2'den itibaren scrape yalnızca diary sayfalarını çeker (~3 istek), saatlik bütçe ve 30 dk devre kesici uygulanır (yukarıda).

VPS'ten Letterboxd erişimi denenmedi; denemek için sunucuda tek komut:
`docker exec gokturkfulser-wrapped-wrapped-1 python -c "import httpx;r=httpx.get('https://letterboxd.com/<kullanici>/diary/films/for/2026/',headers={'User-Agent':'gokturkfulser-wrapped/0.1'});print(r.status_code,'Just a moment' in r.text[:4000])"`
(`200 False` beklenir; `403`/`True` ise veri merkezi IP'si engelli, ZIP yolu kalır).

## Python sürümü

`.python-version` = **3.14**. Gerekçe (endoflife.date, 2026-10): 3.14 bir yıllık olgun sürüm (en son yama 3.14.9),
hata düzeltme desteği 2027-10'a, güvenlik desteği 2030-10'a kadar; ekosistem wheel'leri hazır. 3.15 yalnızca iki
haftalık (2026-10-09), kütüphane/taban image desteği henüz oturmadı; 3.13'ün hata düzeltme desteği 2026-10'da bitti.
Yükseltmek için sırayla `.python-version`, `pyproject.toml` (`requires-python`, ruff `target-version`),
`Dockerfile` taban etiketi; sonra `uv lock` ve testler.

## Yerelde çalıştırma ve test

Gerekenler: [uv](https://docs.astral.sh/uv/) (`winget install astral-sh.uv`), Docker Desktop.

```powershell
cd services/wrapped
uv sync                                  # .venv + kilit dosyasındaki sürümler
uv run uvicorn app.main:app --reload     # http://127.0.0.1:8000/health
uv run pytest                            # testler
uv run ruff check .                      # lint
uv run ruff format .                     # biçimlendirme (CI: ruff format --check)
```

Ortam değişkenleri `app/config.py`'deki `Settings`'ten okunur (`APP_NAME`, `ENVIRONMENT`, `LOG_LEVEL`, ...); yerelde
`.env` dosyası da okunur (git'e girmez). Loglar stdout'a tek satır JSON'dur.

### Docker ile ve Traefik arkasında

```powershell
docker build -t ghcr.io/gokturkfulser/gokturkfulser-wrapped:latest services/wrapped
pnpm infra:up                             # core + ornek + monitoring (bir kez)
docker compose --env-file infra/local.env -p gokturkfulser-wrapped -f infra/apps/wrapped/compose.yml up -d --wait
curl.exe -H "Host: wrapped.localhost" http://localhost/health
docker compose --env-file infra/local.env -p gokturkfulser-wrapped -f infra/apps/wrapped/compose.yml down
```

Yerelde image GHCR'dan çekilmez, yukarıda build ettiğin etiket kullanılır (compose yalnızca image yoksa çeker).

## Image

Çok aşamalı: `builder` (uv ile kilit dosyasından bağımlılıklar) → `runtime` (yalnızca `.venv` + `app/`),
root olmayan kullanıcı (uid 10001), `HEALTHCHECK` (`python -m app.healthcheck`, curl/wget gerekmez),
`read_only` + `/tmp` tmpfs ile çalışır. Sürüm: `--build-arg APP_VERSION=<sha>` → `/health` yanıtında.

**Taban image: `python:3.14-slim-trixie` (varsayılan, ~205 MB).** Gerekçe: glibc tabanlıdır, PyPI'daki
`manylinux` wheel'lerinin hepsi hazır gelir (numpy, pandas, torch, cryptography, psycopg ...); derleme
gerektiren bir bağımlılık eklenince sürpriz çıkmaz, `apt` ve standart araçlar vardır, hata ayıklaması kolaydır,
e-car gibi ağır projelerle aynı tabanı paylaşırız. Tek dezavantajı boyut.

**Alpine (isteğe bağlı, ~101 MB):** `docker build --build-arg PYTHON_IMAGE=python:3.14-alpine ...`. Boyut yarıya
iner; ama musl libc kullanır: bağımlılıkların `musllinux` wheel'i yoksa derleme araçları gerekir (build uzar,
builder aşaması değişir), bazı paketler yavaş ya da farklı davranabilir. Bu şablonun mevcut bağımlılıkları
(fastapi, uvicorn, pydantic-settings) alpine'da amd64 ve arm64'te denendi ve çalışır. CI'da kullanmak için
workflow'daki `build-args` satırına `PYTHON_IMAGE=python:3.14-alpine` ekle.

## CI/CD

`.github/workflows/service-wrapped.yml` (yalnızca `services/wrapped/**` ve kendi dosyası değişince):

1. **test**: `uv sync --locked`, `ruff check`, `ruff format --check`, `pytest`.
2. **image**: PR'da yalnızca `linux/amd64`, push yok, smoke test; `main`'de `linux/amd64,linux/arm64` build edip
   GHCR'a `sha-<7 karakter>` ve `latest` etiketleriyle push eder (yalnızca `GITHUB_TOKEN`, `packages: write`;
   buildx cache'i GitHub Actions cache'inde).
3. **deploy**: yalnızca `main`'de ve repo variable'ı `DEPLOY_TARGET == 'vps'` ise; sunucuda
   `infra/scripts/app-up.sh wrapped` çalıştırır. Variable tanımlı değilken job atlanır, workflow yeşil kalır.

Deploy'u açmak için (Settings → Secrets and variables → Actions): variables `DEPLOY_TARGET=vps`, `VPS_HOST`,
`VPS_USER=deploy`; secrets `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS` (ayrıntı: `infra/README.md`).

İlk kez yayından sonra GHCR paketini repo'ya bağla (Package settings → Manage Actions access) ve private bırak.

### Actions dakika kullanımı (private repo)

Private repo'da Actions dakikası sınırlıdır ve her job dakikaya yukarı yuvarlanarak faturalanır. Bu yüzden:

- **arm64 yalnızca `main`'de, amd64 her PR'da.** arm64 imajı x86 runner'da QEMU emülasyonuyla build edilir ve
  amd64'ten belirgin yavaştır; PR'da yalnızca amd64 build + smoke test yeterlidir (kod mimariden bağımsız, arm64
  uyumluluğunu `main` build'i yakalar). Sunucu arm64 (CAX11) olsa da yalnızca `main` image'ı deploy edilir.
- Aynı PR'daki eski çalışmalar iptal edilir (`concurrency`); workflow yalnızca `services/<app>/**` ve kendi dosyası
  değişince çalışır; buildx katman cache'i (`type=gha`) ve uv cache'i açıktır.

Tahmini süreler (GitHub runner'da **ölçülmedi**; yerelde ölçülen: bu şablonun amd64 build'i ~6–18 sn, QEMU ile arm64
build'i ~20 sn, ikisi de cache'siz ve hızlı ağda; Actions'ta checkout, cache ve QEMU kurulumu eklenir):

| Çalışma | Job'lar | Yaklaşık faturalanan dakika |
| --- | --- | --- |
| PR (test + amd64 + smoke) | test ~1 dk, image ~1–2 dk | ~2–3 |
| `main` (test + amd64+arm64 + push) | test ~1 dk, image ~3–6 dk (arm64 emülasyonu) | ~4–7 |

Aylık ~100 PR çalışması + ~30 `main` çalışması kabaca 400–700 dakikadır. GitHub Free planın private repo kotası
(2.000 dk/ay, Linux 1×) benim doğrulayamadığım bir bilgidir; planındaki kotayı Settings → Billing'den kontrol et.
Ağır bağımlılıklı projelerde (ör. e-car) arm64 emülasyonu çok yavaşlarsa seçenekler: yerel derlemesiz wheel'ler,
arm64 için yerel (native) runner (GitHub'ın standart arm64 runner'ı belgelenmiş dakika ücretiyle sunulur; private
repo'da kullanılabilirliğini planında doğrula), ya da yalnızca sunucu tipine uyan mimariyi build etmek.
