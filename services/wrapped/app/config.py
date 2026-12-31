"""Ortam değişkenlerinden okunan ayarlar (pydantic-settings)."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Ortam değişkeni adları alan adlarıdır: APP_NAME, ENVIRONMENT, LOG_LEVEL, PORT.
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "wrapped"
    environment: str = "production"
    log_level: str = "INFO"
    # uvicorn portu Dockerfile CMD'inde sabit (8000); değiştirirsen ikisini birlikte değiştir.
    port: int = 8000
    # Dağıtılan image'ın sürümü; CI build-arg ile gömer (bkz. Dockerfile).
    version: str = "dev"

    worker_enabled: bool = True  # testlerde kapatılır
    # SQLite dosyası bu klasörde (Docker'da /data volume'u; yerelde ./data).
    data_dir: str = "./data"
    # Yalnızca https://finalcut.gokturkfulser.com + yerel geliştirme origin'leri (virgülle ayrık).
    cors_origins: str = (
        "https://finalcut.gokturkfulser.com,http://localhost:5173,http://localhost:8787,http://localhost:8788,"
        "http://127.0.0.1:5173,http://127.0.0.1:8787,http://127.0.0.1:8788"
    )

    # Kullanıcı adıyla scrape yolu. false: POST /imports/scrape Letterboxd'a hiç gitmeden 503
    # `scrape_disabled` döner, bekleyen scrape işleri çalıştırılmaz (yalnızca ZIP yolu açık).
    # Veri merkezi IP'si Letterboxd tarafından engelliyse (403) kapatılır.
    scrape_enabled: bool = True

    # Letterboxd: dürüst User-Agent, tek eşzamanlı istek, istekler arası en az scrape_delay sn.
    letterboxd_base: str = "https://letterboxd.com"
    boxd_base: str = "https://boxd.it"
    user_agent: str = "gokturkfulser-wrapped/0.1 (kisisel proje; +https://gokturkfulser.com)"
    scrape_delay: float = 1.1
    # Aynı kullanıcı+yıl için bu süre içinde başarılı bir scrape varsa yenisi başlatılmaz.
    scrape_fresh_hours: float = 12
    # Letterboxd'a giden TÜM istekler (scrape, boxd.it, film sayfası) için kayan 1 saatlik üst
    # sınır; sayaç DB'de tutulur (restart sıfırlamaz). Gözlem: ~450 istek/saatte engel geldi.
    # >= 1 olmalı: 0 "hiç istek yok" demek değildir, bunun için `scrape_enabled=false` kullan.
    letterboxd_hourly_budget: int = Field(120, ge=1)
    # `letterboxd_blocked` sonrası bu kadar dakika Letterboxd'a hiç istek atılmaz.
    letterboxd_breaker_minutes: int = 30
    # ZIP'te boxd.it -> slug çözümü yalnızca bu yıllardaki izlemeler için (virgülle ayrık;
    # boş = bu yıl ve önceki yıl). Diğer filmler boxd-<kod> anahtarıyla kalır.
    zip_resolve_years: str = ""
    # ZIP akışı Letterboxd'a HİÇ istek atmaz (boxd.it çözümü ve film sayfası dahil; scrape_enabled
    # ayarından bağımsız): eşleştirme cache -> başlık+yıl -> TMDB araması. true: eski davranış
    # (boxd.it ile slug çözümü + film sayfasından TMDB id; yalnızca bütçe elverirse, bkz.
    # zip_resolve_years).
    zip_letterboxd_resolve: bool = False

    # TMDB (https://developer.themoviedb.org); yoksa enrichment ve başlık araması atlanır.
    tmdb_api_key: str = ""
    tmdb_base: str = "https://api.themoviedb.org/3"
    # Her iş parçacığının TMDB isteğinden önceki bekleyişi (sn); global kilit değil.
    tmdb_delay: float = 0.1
    # Eşzamanlı TMDB istek/poster havuzu (iş parçacığı sayısı). 8 x ~0,1 sn bekleyiş TMDB'nin
    # ~50 istek/sn sınırının altında kalır; 429 gelirse Retry-After havuz genelinde beklenir.
    tmdb_concurrency: int = Field(8, ge=1, le=32)

    # Poster cache (ayrı volume, yedeksiz; Docker'da /posters). TMDB şartı: bilgi en çok 6 ay
    # cache'lenir -> bu süreyi (gün) aşan dosya yeniden indirilir. 150 < 180.
    poster_dir: str = "./posters"
    poster_cache_days: float = 150
    tmdb_image_base: str = "https://image.tmdb.org/t/p"
    # TMDB şartı (6 ay): `tmdb_fetched_at` bu kadar günden eskiyse yenilenir; yenileme başarısızsa
    # (404 dahil) `tmdb_delete_days`'i geçen TMDB verisi silinir. Poster dosyaları da aynı süreyle
    # silinir. Yenileme günde bir (düşük öncelik; import varken durur), turda en çok `batch` film.
    tmdb_refresh_days: float = 150
    tmdb_delete_days: float = 180
    tmdb_refresh_batch: int = 200
    tmdb_refresh_interval_hours: float = 24
    # Kişi verisi (director_people/cast_people + portre) olmayan eski filmleri düşük öncelikle
    # doldurur (import varken durur; turda en çok `batch` film, turlar arası `interval` dakika).
    people_backfill_enabled: bool = True
    people_backfill_batch: int = Field(25, ge=1)  # küçük partiler: API'yi aç bırakır
    people_backfill_workers: int = Field(2, ge=1, le=32)  # arka plan işi az iş parçacığı kullanır
    people_backfill_initial_delay_seconds: float = 60  # açılıştan sonra ilk tur gecikmesi
    people_backfill_pause_seconds: float = 20  # ilerleyen turlar arası bekleme
    people_backfill_interval_minutes: float = 5

    # ZIP sınırları
    zip_max_bytes: int = 20 * 1024 * 1024
    # Bellekte bekleyen ZIP üst sınırı (her biri ≤ zip_max_bytes RAM); aşılırsa 503 busy
    snapshot_retention_days: int = Field(120, ge=1)  # snapshot bu kadar gün sonra silinir
    # /stats/summary için Bearer belirteci; boşsa uç kapalı (404). Elle: `python -m app.summary`.
    stats_token: str = ""
    # Ana sayfadaki kullanım sayacı (GET /config `usage`): başarılı import bu sayıyı AŞINCA görünür.
    usage_min_imports: int = Field(50, ge=0)
    usage_year: int = 2026  # sayaçtaki film sayısı yalnızca bu yıl izlenenlerdir
    og_cache_max_files: int = Field(1500, ge=10)  # OG disk önbelleği (≈ 60-100 KB/dosya)
    zip_queue_max: int = Field(8, ge=1)
    zip_max_files: int = 50
    zip_max_uncompressed: int = 100 * 1024 * 1024
    # İçe aktarma uçları için IP başına: pencere içinde en çok bu kadar istek.
    rate_limit_count: int = 10
    rate_limit_window: int = 600


@lru_cache
def get_settings() -> Settings:
    return Settings()
