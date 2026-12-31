import { ayarCoz, GUVENLI_AYAR, type ServisAyari } from './ayar.ts';

// Servis istemcisi. API taban adresi build-time değişkenden gelir (VITE_WRAPPED_API).
// Sunucu kullanıcıya metin döndürmez: hata yanıtları `detail.code`, aşamalar `stage_code`.
export const API: string = (
  import.meta.env?.VITE_WRAPPED_API ||
  (import.meta.env?.DEV ? 'http://localhost:8000' : 'https://wrapped.gokturkfulser.com')
).replace(/\/$/, '');

export type ImportStatus = {
  id: string;
  kind: 'scrape' | 'zip';
  year: number | null;
  username: string | null;
  snapshot_id: string | null;
  status: 'pending' | 'running' | 'done' | 'failed';
  progress: number;
  stage_code: string;
  stage_current: number | null;
  stage_total: number | null;
  error_code: string | null;
  created_at: string;
  finished_at: string | null;
  reused: boolean;
  queue_position: number | null;
  estimated_wait_seconds: number | null;
  wait_reason: 'budget' | 'breaker' | null;
  blocked_until: string | null;
  /** Önce istenen yıl hazır olunca dolar (status hâlâ 'running' olabilir); story açılabilir. */
  ready_year?: number | null;
  /** Hazır yıldan sonra arka planda süren işin ilerlemesi (0–100). */
  background_progress?: number | null;
};

export type Aday = { id: number; title: string | null; year: number | null; score: number };

export type FilmInfo = {
  slug: string;
  title: string;
  year: number | null;
  tmdb_id: number | null;
  tmdb_match: 'letterboxd' | 'search' | null;
  tmdb_match_confidence: number | null;
  tmdb_enriched: boolean;
  tmdb_candidate: Aday | null;
  runtime: number | null;
};

export type DiaryItem = {
  watched_date: string;
  rating: number | null;
  rewatch: boolean;
  liked: boolean | null;
  has_review: boolean;
  tags: string[];
  source: 'scrape' | 'zip';
  film: FilmInfo;
};

export type YearData = {
  username: string;
  year: number;
  sources: Record<string, string | null>;
  watchlist_available: boolean;
  counts: {
    diary_entries: number;
    unique_films: number;
    rewatches: number;
    reviews: number;
    rated_entries: number;
    liked_entries: number | null;
    total_runtime_minutes: number;
    entries_without_runtime: number;
    watchlist: number;
    rating_distribution: Record<string, number>;
    tmdb_unmatched_films: number;
  };
  diary: DiaryItem[];
  tmdb_unmatched: FilmInfo[];
};

// ---- Stats (sunucu: app/stats/modeller.py) ----
// poster_id: yalnızca posteri bilinen filmlerde tmdb_id; poster adresi `posterUrl(poster_id, boyut)`.
export type FilmRef = { slug: string; title: string; year: number | null; poster_id?: number | null };
export type Excluded = Record<string, number>;

export type Stats = {
  username: string;
  year: number;
  entries: number;
  unique_films: number;
  enriched_films: number;
  heatmap: {
    year: number;
    counts: number[];
    max_count: number;
    active_days: number;
    counted: number;
    busiest_day: GunOzeti;
  } | null;
  en_uzun_seri: { days: number; start: string; end: string; active_days: number } | null;
  en_yogun_hafta: {
    iso_year: number;
    iso_week: number;
    week_start: string;
    start: string;
    end: string;
    count: number;
    long_count: number;
    short_count: number;
    unknown_count: number;
    films: (FilmRef & { watched_date: string; duration: 'long' | 'short' | 'unknown' })[];
  } | null;
  maraton_gunleri: { top: MaratonGunu; days: MaratonGunu[]; excluded: Excluded } | null;
  toplam_sure: {
    minutes: number;
    hours: number;
    days_part: number;
    hours_part: number;
    minutes_part: number;
    counted: number;
    comparisons: { key: string; minutes: number; ratio: number }[];
    featured: string | null;
    excluded: Excluded;
  } | null;
  mevsimsellik: {
    months: { month: number; entries: number; genres: Record<string, number> }[];
    findings: { genre: string; month: number; count: number; lift: number }[];
    counted: number;
    excluded: Excluded;
  } | null;
  hot_take: {
    index: number;
    mean_abs_diff: number;
    mean_diff: number;
    eligible: number;
    sevdigin_kotu_film: FarkFilm | null;
    begenmedigin_klasik: FarkFilm | null;
    begenmedigin_tur: 'classic' | 'crowd_favorite' | null;
    excluded: Excluded;
  } | null;
  obscurity: {
    median_log10: number;
    median_votes: number;
    label: 'mainstream' | 'balanced' | 'niche';
    most_obscure: FilmRef;
    most_obscure_votes: number;
    counted: number;
    excluded: Excluded;
  } | null;
  sinema_yasi: {
    cerceve: 'guncel' | 'yas';
    median_age: number;
    hypothetical_age: number;
    recent_share: number;
    recent_films: number;
    current_year_films: number;
    decades: { decade: number; count: number }[];
    oldest: { film: FilmRef; release_date: string };
    newest: { film: FilmRef; release_date: string };
    counted: number;
    excluded: Excluded;
  } | null;
  ulkeler: { countries: Record<string, number>; country_count: number; counted: number; excluded: Excluded } | null;
  diller: { languages: Record<string, number>; language_count: number; counted: number; excluded: Excluded } | null;
  kisa_filmler: {
    count: number;
    minutes: number;
    series: { name: string; count: number } | null;
    second_series: { name: string; count: number } | null;
    unknown_episodes: number;
    excluded: Excluded;
  } | null;
  kisiler: { yonetmen: Kisi | null; oyuncu: Kisi | null; yonetmen_diger?: KisiOzet[]; oyuncu_diger?: KisiOzet[] } | null;
  oduller: {
    yilin_filmi: FilmOdulu | null;
    hayal_kirikligi: FilmOdulu | null;
    en_uzun_yolculuk: FilmOdulu | null;
    en_kisa: FilmOdulu | null;
    en_eski: FilmOdulu | null;
    excluded: Excluded;
  } | null;
  poster_mozaik: {
    films: (FilmRef & { color: string | null })[];
    with_poster: number;
    without_poster: number;
  } | null;
  yilin_paleti: {
    colors: { hex: string; films: number; example: FilmRef; name?: string }[];
    voters: number;
    gray_films: number;
    without_color: number;
  } | null;
  /** Yılın favorileri (3–5 film; puan desc). Eski servis sürümlerinde yok olabilir. */
  favoriler?: { films: Favori[] } | null;
  /** O yıl ÇIKAN filmlerden puana göre ilk 10 (en az 5). Eski servis sürümlerinde yok. */
  yil_cikanlar?: { films: Favori[]; rated: number } | null;
  /** Jenerik için yönetmen ve oyuncu adları (yıldaki film sayısına göre). */
  jenerik?: { directors: JenerikKisi[]; cast: JenerikKisi[] } | null;
};

export type Favori = FilmRef & { rating: number; liked: boolean | null; diff: number | null; watched_date: string };
export type JenerikKisi = { name: string; films: number };

export type GunOzeti = {
  date: string;
  count: number;
  long_count: number;
  short_count: number;
  unknown_count: number;
};
export type MaratonGunu = {
  date: string;
  count: number;
  long_count: number;
  short_count: number;
  runtime_minutes: number;
  films_without_runtime: number;
  films: FilmRef[];
};
export type FarkFilm = {
  film: FilmRef;
  rating: number;
  vote_average: number;
  vote_count: number;
  diff: number;
  age: number | null;
};
export type FilmOdulu = {
  film: FilmRef;
  rating: number | null;
  liked: boolean | null;
  runtime: number | null;
  release_date: string | null;
  vote_average: number | null;
  vote_count: number | null;
  diff: number | null;
  watched_date: string | null;
};
export type Kisi = {
  name: string;
  films: number;
  rated_films: number;
  avg_rating: number | null;
  film_refs: FilmRef[];
  /** TMDB kişi kimliği; yoksa (eski veri) portre de yoktur. */
  person_id?: number | null;
  has_portrait?: boolean;
};
export type KisiOzet = { name: string; films: number; person_id?: number | null; has_portrait?: boolean };

/** Poster adresi: kendi servisimizden (TMDB'ye doğrudan istek yok). */
export const posterUrl = (tmdbId: number, boyut: 'w92' | 'w185'): string => `${API}/posters/${tmdbId}/${boyut}.jpg`;

/** Kişi portresi: kendi servisimizden (yalnızca servis profile_path'i bildiği kişiler için; yoksa 404). */
export const portreUrl = (kisiId: number): string => `${API}/people/${kisiId}/w185.jpg`;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public retryAfter?: number,
  ) {
    super(code);
  }
}

async function istek<T>(yol: string, init?: RequestInit): Promise<T> {
  let yanit: Response;
  try {
    yanit = await fetch(API + yol, init);
  } catch {
    throw new ApiError(0, 'network');
  }
  if (!yanit.ok) {
    let kod = yanit.status === 422 ? 'validation' : 'bilinmeyen';
    try {
      const govde = (await yanit.json()) as { detail?: { code?: string } };
      if (typeof govde.detail?.code === 'string') kod = govde.detail.code;
    } catch {
      /* gövde JSON değil */
    }
    const ra = Number(yanit.headers.get('retry-after'));
    throw new ApiError(yanit.status, kod, ra > 0 ? ra : undefined);
  }
  return yanit.status === 204 ? (undefined as T) : ((await yanit.json()) as T);
}

/** Servis ayarları; ulaşılamazsa ya da yanıt bozuksa güvenli varsayılan (scrape kapalı). */
export async function okuAyar(zamanAsimiMs = 3000): Promise<ServisAyari> {
  const iptal = new AbortController();
  const sayac = setTimeout(() => iptal.abort(), zamanAsimiMs);
  try {
    const yanit = await fetch(`${API}/config`, { signal: iptal.signal });
    return yanit.ok ? ayarCoz(await yanit.json()) : GUVENLI_AYAR;
  } catch {
    return GUVENLI_AYAR;
  } finally {
    clearTimeout(sayac);
  }
}

export const baslatScrape = (username: string, year: number) =>
  istek<ImportStatus>('/imports/scrape', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, year }),
  });

export type ZipOlusturuldu = ImportStatus & { owner_token: string };

export const yukleZip = (dosya: File) => {
  const form = new FormData();
  form.append('file', dosya);
  return istek<ZipOlusturuldu>('/imports/zip', { method: 'POST', body: form });
};

export const getImport = (id: string) => istek<ImportStatus>(`/imports/${encodeURIComponent(id)}`);

// Veri kaynağı: 'u' = herkese açık scrape (kullanıcı adı), 'z' = ZIP snapshot'ı (tahmin edilemez id).
export type Kaynak = { tur: 'u' | 'z'; anahtar: string };

const kaynakYolu = (k: Kaynak, year: number) =>
  k.tur === 'u'
    ? `/profiles/${encodeURIComponent(k.anahtar)}/years/${year}`
    : `/snapshots/${encodeURIComponent(k.anahtar)}/years/${year}`;

export const getYil = (k: Kaynak, year: number) => istek<YearData>(kaynakYolu(k, year));
export const getStats = (k: Kaynak, year: number) => istek<Stats>(`${kaynakYolu(k, year)}/stats`);

export const silSnapshot = (id: string, ownerToken: string) =>
  istek<void>(`/snapshots/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });

// owner_token yalnızca bu tarayıcıda (localStorage) tutulur; erişim engelliyse sessizce yok sayılır.
const anahtar = (id: string) => `wrapped:owner:${id}`;

export function tokenKaydet(id: string, token: string): void {
  try {
    localStorage.setItem(anahtar(id), token);
  } catch {
    /* depolama kapalı/dolu: silme düğmesi görünmez */
  }
}

export function tokenOku(id: string): string | null {
  try {
    return localStorage.getItem(anahtar(id));
  } catch {
    return null;
  }
}

export function tokenSil(id: string): void {
  try {
    localStorage.removeItem(anahtar(id));
  } catch {
    /* yok say */
  }
}
