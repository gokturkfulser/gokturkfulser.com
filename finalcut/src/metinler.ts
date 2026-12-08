// Tüm kullanıcıya görünen metinler burada, { en, tr } olarak. İki dilde AYNI anahtarlar zorunlu:
// `tr` tipi `en`'in anahtarlarından türer; eksik ya da fazla anahtar tür hatası verir.
// Çoğul: `<ad>_one` / `<ad>_other` çifti (Intl.PluralRules); `tn('<ad>', n)` doğru olanı seçer.
// Yer tutucular `{ad}`; hata/aşama/ödül/karşılaştırma/etiket adları da buradan çevrilir.

export type Dil = 'en' | 'tr';

const en = {
  // --- kabuk ---
  uygulama_adi: 'Final Cut',
  dil_gec_etiket: "Türkçe'ye geç",
  dil_gec_kod: 'TR',
  dil_gec_lang: 'tr',
  basa_don: '← Back to start',
  yukleniyor: 'Loading…',

  // --- ana sayfa ---
  ana_ozet: 'Your Letterboxd year as numbers, streaks, hot takes and a world map.',
  sekmeler_etiketi: 'How to import',
  sekme_kullanici: 'By username',
  sekme_zip: 'Upload ZIP',
  kullanici_giris:
    'Reads the diary entries of the year you pick from your public Letterboxd profile. To be polite to Letterboxd, only diary pages are fetched, one at a time and slowly, within an hourly request budget; if it is busy you wait in a queue. The watchlist is not fetched this way; it only shows up with a ZIP.',
  etiket_kullanici: 'Letterboxd username',
  yer_tutucu_kullanici: 'example_user',
  etiket_yil: 'Year',
  dugme_ice_aktar: 'Import',
  zip_nasil: 'How do I export my Letterboxd data?',
  zip_adim1: 'Sign in to Letterboxd on the website (not the app). A phone browser works too.',
  zip_adim2: 'Open letterboxd.com → Settings → Data.',
  zip_adim3: 'Press "Export your data"; a ZIP downloads after a few seconds.',
  zip_adim4: 'Upload that ZIP below exactly as it is; there is no need to unzip it. 20 MB at most.',
  zip_export_link: 'Open the Letterboxd export page (new tab)',
  zip_aciklama:
    'The ZIP holds your diary, ratings, reviews, watchlist and likes; the username is read from inside it. The ZIP file itself is not stored on the server, only the parsed data is.',
  etiket_zip: 'Export ZIP file',
  dugme_yukle: 'Upload',
  zip_cok_buyuk: 'The file is over the 20 MB limit.',
  not_baslik: 'Where is my data kept?',
  not_kullanici:
    'Data fetched by username comes from public Letterboxd pages and is stored under that username; anyone can fetch it again for the same username.',
  not_zip:
    'Your ZIP data is not tied to a username: it is stored behind an unguessable link, and anyone with the link can see it. The right to delete (a secret key) stays only in this browser; the "Delete my data" button on the result page shows up in this browser only. If you lose the key or switch browsers, you cannot delete it.',

  // --- ilerleme ---
  ilerleme_baslik: 'Import',
  ilerleme_alt: 'Progress',
  asama_queued: 'Waiting in line…',
  asama_starting: 'Starting…',
  asama_diary_page: 'Reading diary page {current}…',
  asama_tmdb_match: 'Matching films ({current}/{total})…',
  asama_writing: 'Saving…',
  asama_tmdb_enrich: 'Fetching film details ({current}/{total})…',
  asama_tmdb_skipped: 'Film details skipped',
  asama_done: 'Done',
  asama_failed: 'Failed',
  asama_waiting_letterboxd: 'Waiting for a free Letterboxd slot…',
  asama_zip_reading: 'Reading the ZIP…',
  asama_zip_links: 'Resolving film links ({current}/{total})…',
  asama_zip_search: 'Searching TMDB ({current}/{total})…',
  asama_film_pages: 'Reading film pages ({current}/{total})…',
  sira_yer: 'Your place in line: {n}.',
  sira_breaker:
    'Letterboxd blocked a request recently, so the service is not sending it any requests for a short while.',
  sira_budget:
    'The hourly request budget for Letterboxd is used up; the job starts by itself when room frees up.',
  sira_bekleme: 'Estimated wait: {sure}.',
  sira_zip_once: 'If you would rather not wait, the ',
  sira_zip_link: 'Upload ZIP',
  sira_zip_sonra: ' tab never sends a request to Letterboxd.',
  sure_sn: 'about {n} s',
  sure_dk: 'about {n} min',
  taze_not:
    'This data was fetched {once} ago; asking again within 12 hours does not hit Letterboxd again.',
  taze_dk: '{n} min',
  taze_sa: '{n} h',
  bitti_ac: 'See {user} · {year}',
  bitti_yil_sor: 'Data for "{user}" is in. Which year do you want to see?',
  bitti_yil_ac: 'Open',
  zip_sekmesine_git: 'Go to the Upload ZIP tab',
  yeniden_deneniyor: 'Retrying…',
  import_yok: 'This import could not be found.',

  // --- hatalar (kod -> metin) ---
  hata_profile_not_found:
    'No public Letterboxd profile with this username was found. Check the spelling.',
  hata_profile_private: 'This profile looks private. Make it public or use the ZIP route instead.',
  hata_year_empty: 'There are no diary entries for this year. Check the year.',
  hata_letterboxd_blocked:
    'Letterboxd blocked the request (it may not allow automated access). Use the "Upload ZIP" tab instead: export your Letterboxd data and upload it here.',
  hata_letterboxd_rate_limited:
    'Letterboxd says it received too many requests. Try again in a while.',
  hata_scrape_disabled:
    'Importing by username is switched off for now. Please use the "Upload ZIP" route: export your Letterboxd data and upload the ZIP here.',
  hata_letterboxd_unavailable: 'Letterboxd is not responding right now. Try again in a while.',
  hata_zip_invalid:
    'This is not a valid Letterboxd export ZIP (profile.csv or diary.csv is missing).',
  hata_zip_too_large: 'The ZIP file is over the allowed size.',
  hata_zip_lost: 'The service restarted before your ZIP was processed. Please upload it again.',
  hata_snapshot_deleted: 'This ZIP data was deleted while it was being processed.',
  hata_internal_error: 'Something unexpected went wrong. Try again in a while.',
  hata_rate_limited: 'Too many attempts. Try again in about {minutes} minutes.',
  hata_import_not_found: 'This import could not be found.',
  hata_snapshot_not_found: 'This ZIP data could not be found (it may have been deleted).',
  hata_year_no_data:
    'There is no saved data for this link and year (it may have been deleted or never imported).',
  hata_owner_token_required: 'The key needed to delete this is missing.',
  hata_owner_token_invalid: 'The key for this data is not valid.',
  hata_network: 'Could not reach the service. Check your connection and try again.',
  hata_validation: 'Please check the values you entered.',
  hata_bilinmeyen: 'Something unexpected went wrong.',

  // --- story: ortak ---
  story_etiket: 'Wrapped story',
  story_ilerleme_etiket: 'Story progress',
  story_onceki: 'Previous slide',
  story_sonraki: 'Next slide',
  story_sayac: '{n} / {total}',
  story_ipucu: 'Tap the right side, or press → to continue',
  story_ham: 'Raw data',
  story_ana: 'Home',
  story_yok: 'Not enough data for a story yet.',
  story_sil: 'Delete my data',
  story_sil_onay: 'Delete this ZIP data from the server for good?',
  story_link_notu: 'Anyone with this page link can see this data.',
  story_kapat: 'Close the story',
  bilgi_etiket: 'About these numbers',
  bilgi_kapat: 'Hide the notes',

  // --- story: kapak ---
  kapak_ust: 'Your {year} in film',
  kapak_zip_adi: 'Your ZIP',
  kapak_film_one: '{n} film watched',
  kapak_film_other: '{n} films watched',
  kapak_kayit: '{n} diary entries, rewatches included',

  // --- story: toplam süre ---
  sure_baslik: 'You spent',
  sure_gun_one: '{n} day',
  sure_gun_other: '{n} days',
  sure_saat_one: '{n} hour',
  sure_saat_other: '{n} hours',
  sure_dakika_one: '{n} minute',
  sure_dakika_other: '{n} minutes',
  sure_aciklama: 'That is {minutes} minutes of film back to back, without a single break.',
  sure_karsilastirma: 'That is about {ratio}× {name}.',
  sure_dipnot:
    'Based on {counted} entries with a known runtime (rewatches included). Not counted: {excluded} entries without a runtime. Comparison runtimes come from TMDB.',
  karsilastirma_titanic: 'Titanic',
  karsilastirma_star_wars_original: 'the original Star Wars trilogy',
  karsilastirma_godfather_trilogy: 'The Godfather trilogy',
  karsilastirma_lotr_trilogy: 'The Lord of the Rings trilogy (theatrical cuts)',
  karsilastirma_harry_potter_saga: 'the whole Harry Potter saga',
  grafik_sure_etiket: 'Total watch time compared with other long watches',

  // --- story: heatmap + seri ---
  heatmap_baslik_one: '{n} day with a film',
  heatmap_baslik_other: '{n} days with a film',
  heatmap_seri: 'Longest streak: {days} days in a row, {start} – {end}.',
  heatmap_en_cok: 'Busiest day: {date}, {n} films.',
  heatmap_en_cok_kisa: 'Busiest day: {date}, {n} films, {short} of them short.',
  heatmap_lejant: 'Lighter to brighter: no film, 1, 2, 3 or more films that day.',
  heatmap_ay_etiket: '{month}',
  heatmap_etiket: 'Calendar heatmap: films watched on each day of the year',
  heatmap_tablo_ay: 'Month',
  heatmap_tablo_film: 'Films',
  heatmap_tablo_gun: 'Active days',

  // --- story: hafta / maraton ---
  hafta_baslik: 'Your busiest week',
  hafta_ozet_one: '{n} full-length film in a single week ({start} – {end}).',
  hafta_ozet_other: '{n} full-length films in a single week ({start} – {end}).',
  hafta_kisa_one: 'Plus {n} short film.',
  hafta_kisa_other: 'Plus {n} short films.',
  hafta_lejant: 'Bright: films of 40+ minutes. Dim: shorts or films without a runtime.',
  hafta_dipnot:
    'The busiest week is the one with the most films of 40+ minutes; shorts are shown separately. Only days inside {year} count, so a week that spills over the year edge is cut off at it.',
  hafta_gunler_etiket: 'Films per day in your busiest week',
  hafta_tablo_gun: 'Day',
  hafta_tablo_film: 'Film',
  maraton_baslik: 'Marathon day',
  maraton_ozet: '{date}: {count} films, {sure} of runtime.',
  maraton_filmler: 'What you watched that day',
  maraton_diger: '… and {n} more',
  maraton_gun_one: 'You had {n} marathon day this year.',
  maraton_gun_other: 'You had {n} marathon days this year.',
  maraton_etiket: 'Runtime of your biggest marathon days',
  maraton_dipnot:
    'A marathon day is 5+ hours of runtime in a single day, or 3+ films of 40+ minutes. Shorts and films without a runtime do not count towards the film count; {n} films have no runtime and add 0 minutes.',
  sure_hm: '{h} h {m} min',
  sure_h: '{h} h',
  sure_m: '{m} min',

  // --- story: mevsimsellik ---
  mevsim_baslik: 'Your {genre} season',
  mevsim_ozet: 'In {month} you watched {count} {genre} films, {lift}× your usual share.',
  mevsim_ikinci: 'Also: {genre} in {month} ({lift}×).',
  mevsim_etiket: 'Films of this genre per month',
  mevsim_grafik: '{genre} films by month',
  mevsim_vurgu: 'Highlighted: {month}, {count} films',
  mevsim_dipnot:
    'Based on {counted} entries with genre data; {excluded} without genre data are not counted. A genre needs at least 3 films in the month to count.',
  mevsim_tablo_ay: 'Month',
  mevsim_tablo_film: 'Films',

  // --- story: sinema yaşı ---
  yas_baslik: 'Your median film is {yil} old',
  yas_yil_one: '{n} year',
  yas_yil_other: '{n} years',
  yas_hipotetik: 'Someone who was 20 when these films hit cinemas would be {age} today.',
  yas_en_eski: 'Oldest: {title} ({year})',
  yas_en_yeni: 'Newest: {title} ({year})',
  yas_onyil_etiket: 'Films by decade of release',
  yas_onyil: '{decade}s',
  yas_dipnot:
    'Based on {counted} films with a release date; {excluded} without one are not counted. "Recent" means released in the last 5 years, this year included.',
  yas_guncel_baslik: '{pct} of your films are from the last 5 years',
  yas_guncel_bu_yil_one: '{n} of them came out in {year} itself.',
  yas_guncel_bu_yil_other: '{n} of them came out in {year} itself.',
  yas_guncel_median: 'Your median film is {yil} old.',
  kisa_baslik_one: '{n} short film',
  kisa_baslik_other: '{n} short films',
  kisa_sure: 'Together that is {sure} of film.',
  kisa_seri_baslik_one: '{n} episode of {name}',
  kisa_seri_baslik_other: '{n} episodes of {name}',
  kisa_seri_ikinci_one: 'Plus {n} episode of {name}.',
  kisa_seri_ikinci_other: 'Plus {n} episodes of {name}.',
  kisa_bilinmeyen_one: '{n} episode has no runtime yet, so it is left out of the minutes.',
  kisa_bilinmeyen_other: '{n} episodes have no runtime yet, so they are left out of the minutes.',
  kisa_toplam_one: 'Besides that, {n} short film, {sure} together.',
  kisa_toplam_other: 'Besides that, {n} short films, {sure} together.',
  kisa_etiket: 'Short films',
  kisa_dipnot:
    'A short is a film under 40 minutes; rewatches are counted like in the total. A series is a title prefix (“X: …” or “X - …”) shared by at least 3 different films, looked for among all entries including the {n} without a runtime; those episodes count as episodes but not in the minutes, and entries without a runtime are never counted as shorts.',
  yas_tablo_onyil: 'Decade',
  yas_tablo_film: 'Films',

  // --- story: obscurity ---
  obs_baslik_mainstream: 'Mostly mainstream',
  obs_baslik_balanced: 'A balanced mix',
  obs_baslik_niche: 'Deep-cut territory',
  obs_medyan_one: 'The median film you watched has {votes} vote on TMDB.',
  obs_medyan_other: 'The median film you watched has {votes} votes on TMDB.',
  obs_en_nis_one: 'The most obscure: {title}, with {votes} vote.',
  obs_en_nis_other: 'The most obscure: {title}, with {votes} votes.',
  obs_olcek_etiket: 'Where your median film sits on a log scale of TMDB votes',
  obs_dipnot:
    'Based on {counted} films with TMDB votes; {excluded} not counted. Fewer votes means fewer people have rated the film.',
  obs_olcek_alt: '1 vote',
  obs_olcek_ust: '1M votes',

  // --- story: hot take ---
  hot_baslik: 'Hot take index',
  hot_ozet: 'On average you differ from the TMDB crowd by {diff} on a 10-point scale.',
  hot_yon_comert: 'You tend to rate higher than the crowd.',
  hot_yon_cimri: 'You tend to rate lower than the crowd.',
  hot_yon_denge: 'Your ratings sit right around the crowd.',
  hot_sevdigin: 'You loved it more than anyone',
  hot_begenmedigin_classic: 'You were not buying this classic',
  hot_begenmedigin_crowd: 'A crowd favourite that left you cold',
  hot_film_ozet: 'You: {rating} ★ · TMDB: {avg}/10 ({votes} votes)',
  hot_dipnot:
    'Based on {eligible} rated films with 100+ TMDB votes (your stars × 2 against the TMDB average). Not counted: {unrated} unrated, {no_tmdb} without TMDB data, {low_votes} with fewer than 100 votes.',
  hot_etiket: 'Hot take index on a 0 to 100 scale',

  // --- story: ülkeler / diller ---
  ulke_baslik: '{countries} countries, {languages} languages',
  ulke_baslik_tek: '{countries} countries',
  ulke_en_cok: 'Most films came from {country} ({n}).',
  ulke_harita_etiket: 'World map shaded by the number of films from each country',
  ulke_liste: 'Top countries',
  dil_liste: 'Top languages',
  ulke_film_one: '{n} film',
  ulke_film_other: '{n} films',
  ulke_dipnot:
    'Countries: {c} films with production-country data ({cx} without); languages: {l} films with an original language ({lx} without data are not counted). A co-production counts for every country.',

  // --- story: yönetmen / oyuncu ---
  kisi_baslik: 'The faces of your year',
  kisi_yonetmen: 'Director of the year',
  kisi_oyuncu: 'Actor of the year',
  kisi_film_one: '{n} film',
  kisi_film_other: '{n} films',
  kisi_ort: 'average rating {avg} ★',
  kisi_ort_yok: 'no ratings',
  kisi_dipnot:
    'The most films watched wins; a tie goes to the higher average rating. Actors only count when billed in the top 5. At least 2 films are needed.',

  // --- story: ödüller ---
  odul_baslik: 'The awards',
  odul_yilin_filmi: 'Film of the year',
  odul_hayal_kirikligi: 'Biggest disappointment',
  odul_en_uzun_yolculuk: 'Longest journey',
  odul_en_kisa: 'Shortest watch',
  odul_en_eski: 'Oldest film',
  odul_yilin_yonetmeni: 'Director of the year',
  odul_yilin_oyuncusu: 'Actor of the year',
  odul_gerekce_film: 'Rated {rating} ★',
  odul_gerekce_film_begeni: 'Rated {rating} ★ and liked',
  odul_gerekce_hayal: 'You gave {rating} ★, TMDB says {avg}',
  odul_gerekce_sure: '{sure}',
  odul_gerekce_eski: 'Released {date}',
  odul_gerekce_kisi: '{n} films · {ort}',
  odul_dipnot:
    'Awards go out in this order and a film wins at most one. Ties are broken by rules (liked, then biggest gap vs TMDB, then earliest watch). Shortest watch only looks at films of 40+ minutes ({short} shorts left out). Not counted: {unrated} unrated, {no_runtime} without a runtime, {no_release_date} without a release date.',

  // --- story: poster mozaiği / yılın renkleri ---
  mozaik_baslik: 'Your year in posters',
  mozaik_etiket: 'Posters of every film you watched, sorted by colour',
  mozaik_posterisiz_one: '+{n} film without a poster',
  mozaik_posterisiz_other: '+{n} films without posters',
  palet_baslik: 'Colours of the year',
  palet_etiket: 'The five colours of your year',
  palet_oy_one: '{n} film',
  palet_oy_other: '{n} films',
  palet_ornek: 'e.g. {film}',
  palet_tablo_renk: 'Colour',
  palet_tablo_film: 'Films',
  palet_tablo_ornek: 'Example',
  mozaik_dipnot:
    'Posters come from TMDB and are sorted by their most dominant colour (very dark, very light and grey pixels are ignored): colourful ones by hue, then lightness; then grey ones; films without a poster ({none}) are left out of the mosaic. The five colours: every film votes once with its dominant colour, similar hues are grouped, and the five most voted groups are shown with an example film. {voters} films voted; {gray} grey and {nocolor} colourless ones did not.',

  // --- story: yönetmen/oyuncu ağı ---
  ag_baslik: 'Your film circle',
  ag_ozet: '{people} names, {links} connections between them.',
  ag_dusen_one: '{n} less connected name was left out so every label stays readable.',
  ag_dusen_other: '{n} less connected names were left out so every label stays readable.',
  ag_etiket: 'Network of directors and actors who share films in your year',
  ag_lejant_yonetmen: 'Director',
  ag_lejant_oyuncu: 'Actor',
  ag_lejant_vurgu: 'Ringed: your director and actor of the year',
  ag_en_guclu: 'Strongest connections',
  ag_baglanti_one: '{a} & {b}: {n} film together',
  ag_baglanti_other: '{a} & {b}: {n} films together',
  ag_tablo_kisi: 'Person',
  ag_tablo_rol: 'Role',
  ag_tablo_film: 'Films',
  ag_tablo_baglanti: 'Connected to',
  ag_rol_director: 'director',
  ag_rol_actor: 'actor',
  ag_dipnot:
    'Dots are directors with at least 2 films this year and actors billed in the top 5 of at least 2 films; a line means two people share a film, and thicker lines mean more shared films. At most 30 people are drawn (most connected first); the layout is computed once and does not move.',

  // --- TMDB atfı (kapanış slaytı + form sayfası) ---
  tmdb_atif: 'This website uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.',
  tmdb_atif_resmi: 'This website uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.',
  tmdb_logo_alt: 'TMDB logo',
  marka: 'Final Cut',
  marka_by: 'by gokturkfulser.com',

  // --- story: kapanış ---
  kapanis_baslik: '{year}, summed up',
  kapanis_film: 'films',
  kapanis_saat: 'hours',
  kapanis_seri: 'day streak',
  kapanis_ulke: 'countries',
  kapanis_hot: 'hot take index',
  kapanis_yas: 'median film age',
  kapanis_guncel: 'from the last 5 years',
  kapanis_basa: 'Start over',
  kapanis_ham: 'See the raw data',
  paylas_baslik: 'Share your year',
  paylas_kart_ozet: 'Summary',
  paylas_kart_mozaik: 'Posters',
  paylas_kart_oduller: 'Awards',
  paylas_dugme: 'Share',
  paylas_hazirlaniyor: 'Preparing the image…',
  paylas_paylasildi: 'Shared.',
  paylas_indirildi: 'Saved as an image file.',
  paylas_hata: 'The image could not be created. Try again in a moment.',
  paylas_onizleme_alt: 'Preview of the share image',
  kart_alan: 'finalcut.gokturkfulser.com',

  // --- ham görünüm ---
  ham_baslik: 'Raw data · {etiket}',
  ham_ozet_baslik: 'Summary',
  ham_dagilim: 'Rating distribution (entries)',
  ham_puansiz: 'unrated',
  ham_eslesmeyen: 'Films without a TMDB match ({n})',
  ham_hepsi_eslesti: 'Everything matched.',
  ham_aday: 'best candidate: {title}, confidence {pct}% (threshold 70%, not counted as a match)',
  ham_aday_yok: 'no candidate',
  ham_yil_yok: 'year missing',
  ham_g_kayit: 'Diary entries (total films)',
  ham_g_benzersiz: 'Unique films',
  ham_g_rewatch: 'Rewatches',
  ham_g_yorum: 'Reviewed entries',
  ham_g_puanli: 'Rated entries',
  ham_g_begeni: 'Liked entries',
  ham_g_begeni_yok: 'unknown (a scrape does not show likes)',
  ham_g_sure: 'Total runtime (TMDB)',
  ham_g_sure_eksik: '{n} entries without a runtime',
  ham_g_watchlist: 'Watchlist',
  ham_g_watchlist_yok: 'shown with a ZIP only (a scrape does not fetch the watchlist)',
  ham_g_kaynak: 'Source',
  ham_g_kaynak_deger: 'diary: {diary} · watchlist: {watchlist}',
  ham_tablo: 'Diary ({n} rows)',
  ham_tablo_etiket: 'Diary table',
  ham_kolon_tarih: 'Date',
  ham_kolon_film: 'Film',
  ham_kolon_yil: 'Year',
  ham_kolon_puan: 'Rating',
  ham_kolon_yeniden: 'Rewatch',
  ham_kolon_begeni: 'Liked',
  ham_kolon_yorum: 'Review',
  ham_kolon_etiket: 'Tags',
  ham_kolon_kaynak: 'Source',
  ham_kolon_tmdb: 'TMDB',
  ham_kolon_sure: 'Runtime',
  ham_evet: 'yes',
  ham_var: 'yes',
  ham_arama: 'search {pct}%',
  ham_story_link: '← Back to the story',
} as const;

type Anahtar = keyof typeof en;

const tr: Record<Anahtar, string> = {
  uygulama_adi: 'Final Cut',
  dil_gec_etiket: 'Switch to English',
  dil_gec_kod: 'EN',
  dil_gec_lang: 'en',
  basa_don: '← Başa dön',
  yukleniyor: 'Yükleniyor…',

  ana_ozet: 'Letterboxd yılın: sayılar, seriler, aykırı fikirler ve bir dünya haritası.',
  sekmeler_etiketi: 'Veri alma yolu',
  sekme_kullanici: 'Kullanıcı adıyla',
  sekme_zip: 'ZIP yükle',
  kullanici_giris:
    "Herkese açık Letterboxd günlüğünden seçtiğin yılın kayıtlarını alır. Letterboxd'a nazik davranmak için yalnızca günlük sayfaları, tek tek ve yavaş çekilir; saatlik bir istek bütçesi vardır, yoğunsa sıra beklersin. Watchlist bu yolla alınmaz; yalnızca ZIP ile görünür.",
  etiket_kullanici: 'Letterboxd kullanıcı adı',
  yer_tutucu_kullanici: 'ornek_kullanici',
  etiket_yil: 'Yıl',
  dugme_ice_aktar: 'İçe aktar',
  zip_nasil: 'Letterboxd verini nasıl export edersin?',
  zip_adim1: "Letterboxd'a web sitesinden giriş yap (uygulamadan değil). Telefondaki tarayıcıdan da olur.",
  zip_adim2: 'letterboxd.com → Settings → Data sayfasını aç.',
  zip_adim3: '"Export your data" düğmesine bas; birkaç saniye sonra bir ZIP indirilir.',
  zip_adim4: "İndirdiğin ZIP'i aşağıdan olduğu gibi yükle; açmana gerek yok. En fazla 20 MB.",
  zip_export_link: "Letterboxd'un export sayfasını aç (yeni sekme)",
  zip_aciklama:
    "ZIP; günlüğünü, puanlarını, yorumlarını, watchlist'ini ve beğenilerini içerir; kullanıcı adı ZIP'in içinden okunur. ZIP dosyasının kendisi sunucuda saklanmaz, yalnızca ayrıştırılmış veri saklanır.",
  etiket_zip: 'Export ZIP dosyası',
  dugme_yukle: 'Yükle',
  zip_cok_buyuk: 'Dosya 20 MB sınırını aşıyor.',
  not_baslik: 'Verin nerede saklanır?',
  not_kullanici:
    'Kullanıcı adıyla alınan veri herkese açık Letterboxd sayfalarından gelir ve kullanıcı adıyla saklanır; aynı kullanıcı adı için herkes yeniden alabilir.',
  not_zip:
    'ZIP verin kullanıcı adına bağlanmaz: tahmin edilemez bir bağlantıyla saklanır ve bağlantıyı bilen herkes görebilir. Silme yetkisi (gizli bir anahtar) yalnızca bu tarayıcıda tutulur; sonuç sayfasındaki "Verimi sil" düğmesi yalnızca bu tarayıcıda görünür. Anahtarı kaybedersen ya da başka tarayıcıya geçersen silemezsin.',

  ilerleme_baslik: 'İçe aktarma',
  ilerleme_alt: 'İlerleme',
  asama_queued: 'Sırada bekliyor…',
  asama_starting: 'Başlıyor…',
  asama_diary_page: 'Günlük sayfası {current} okunuyor…',
  asama_tmdb_match: 'Filmler eşleştiriliyor ({current}/{total})…',
  asama_writing: 'Kaydediliyor…',
  asama_tmdb_enrich: 'Film ayrıntıları alınıyor ({current}/{total})…',
  asama_tmdb_skipped: 'Film ayrıntıları atlandı',
  asama_done: 'Tamamlandı',
  asama_failed: 'Başarısız',
  asama_waiting_letterboxd: "Letterboxd'a istek sırası bekleniyor…",
  asama_zip_reading: 'ZIP okunuyor…',
  asama_zip_links: 'Film bağlantıları çözülüyor ({current}/{total})…',
  asama_zip_search: 'TMDB aranıyor ({current}/{total})…',
  asama_film_pages: 'Film sayfaları okunuyor ({current}/{total})…',
  sira_yer: 'Sıradaki yerin: {n}.',
  sira_breaker:
    "Letterboxd son denemede isteği engelledi; servis kısa bir süre Letterboxd'a hiç istek atmıyor.",
  sira_budget: "Letterboxd'a saatlik istek bütçesi doldu; iş bütçede yer açılınca otomatik başlar.",
  sira_bekleme: 'Tahmini bekleme: {sure}.',
  sira_zip_once: 'Beklemek istemezsen ',
  sira_zip_link: 'ZIP yükle',
  sira_zip_sonra: " sekmesi Letterboxd'a hiç istek atmadan çalışır.",
  sure_sn: 'yaklaşık {n} sn',
  sure_dk: 'yaklaşık {n} dk',
  taze_not:
    "Bu veri {once} önce alındı; 12 saat içinde tekrar istenirse Letterboxd'a yeniden gidilmez.",
  taze_dk: '{n} dk',
  taze_sa: '{n} sa',
  bitti_ac: '{user} · {year} verisini gör',
  bitti_yil_sor: '"{user}" için veri alındı. Hangi yılın özetini görmek istersin?',
  bitti_yil_ac: 'Aç',
  zip_sekmesine_git: 'ZIP yükle sekmesine git',
  yeniden_deneniyor: 'Yeniden deneniyor…',
  import_yok: 'Bu içe aktarma bulunamadı.',

  hata_profile_not_found:
    'Bu kullanıcı adıyla herkese açık bir Letterboxd profili bulunamadı. Yazımı kontrol et.',
  hata_profile_private:
    'Bu profil gizli görünüyor. Profilini herkese açık yap ya da ZIP yolunu kullan.',
  hata_year_empty: 'Bu yıl için günlükte hiç kayıt yok. Yılı kontrol et.',
  hata_letterboxd_blocked:
    'Letterboxd isteği engelledi (otomatik erişime izin vermiyor olabilir). Bunun yerine "ZIP yükle" sekmesini kullan: Letterboxd verini export edip buraya yükleyebilirsin.',
  hata_letterboxd_rate_limited:
    'Letterboxd çok sık istek yapıldığını söyledi. Biraz sonra tekrar dene.',
  hata_scrape_disabled:
    'Kullanıcı adıyla alım şimdilik kapalı. Bunun yerine "ZIP yükle" yolunu kullan: Letterboxd verini export edip ZIP dosyasını buraya yükle.',
  hata_letterboxd_unavailable: 'Letterboxd şu an yanıt vermiyor. Biraz sonra tekrar dene.',
  hata_zip_invalid:
    "Bu dosya geçerli bir Letterboxd export ZIP'i değil (profile.csv ya da diary.csv eksik).",
  hata_zip_too_large: 'ZIP dosyası izin verilen boyutu aşıyor.',
  hata_zip_lost: 'Servis yeniden başlatıldığı için yüklenen ZIP işlenemedi. Lütfen yeniden yükle.',
  hata_snapshot_deleted: 'Bu ZIP verisi işlenirken silindi.',
  hata_internal_error: 'Beklenmedik bir hata oluştu. Biraz sonra tekrar dene.',
  hata_rate_limited: 'Çok fazla deneme yaptın. Yaklaşık {minutes} dakika sonra tekrar dene.',
  hata_import_not_found: 'Bu içe aktarma bulunamadı.',
  hata_snapshot_not_found: 'Bu ZIP verisi bulunamadı (silinmiş olabilir).',
  hata_year_no_data:
    'Bu bağlantı ve yıl için kayıtlı veri yok (silinmiş ya da hiç alınmamış olabilir).',
  hata_owner_token_required: 'Silmek için gereken anahtar eksik.',
  hata_owner_token_invalid: 'Bu verinin anahtarı geçerli değil.',
  hata_network: 'Servise ulaşılamadı. Bağlantını kontrol edip tekrar dene.',
  hata_validation: 'Girdiğin değerleri kontrol et.',
  hata_bilinmeyen: 'Beklenmedik bir hata oluştu.',

  story_etiket: 'Wrapped hikâyesi',
  story_ilerleme_etiket: 'Hikâye ilerlemesi',
  story_onceki: 'Önceki slayt',
  story_sonraki: 'Sonraki slayt',
  story_sayac: '{n} / {total}',
  story_ipucu: 'Devam etmek için sağ tarafa dokun ya da → tuşuna bas',
  story_ham: 'Ham veri',
  story_ana: 'Ana sayfa',
  story_yok: 'Hikâye için henüz yeterli veri yok.',
  story_sil: 'Verimi sil',
  story_sil_onay: 'Bu ZIP verisi sunucudan kalıcı olarak silinsin mi?',
  story_link_notu: 'Bu sayfanın bağlantısını bilen herkes bu veriyi görebilir.',
  story_kapat: 'Hikâyeyi kapat',
  bilgi_etiket: 'Bu sayılar hakkında',
  bilgi_kapat: 'Notları gizle',

  kapak_ust: '{year} sinema yılın',
  kapak_zip_adi: 'ZIP verin',
  kapak_film_one: '{n} film izledin',
  kapak_film_other: '{n} film izledin',
  kapak_kayit: 'yeniden izlemeler dahil {n} günlük kaydı',

  sure_baslik: 'Toplam süre',
  sure_gun_one: '{n} gün',
  sure_gun_other: '{n} gün',
  sure_saat_one: '{n} saat',
  sure_saat_other: '{n} saat',
  sure_dakika_one: '{n} dakika',
  sure_dakika_other: '{n} dakika',
  sure_aciklama: 'Yani tek bir mola vermeden arka arkaya {minutes} dakika film.',
  sure_karsilastirma: '{name} yaklaşık {ratio} kez izlemek demek.',
  sure_dipnot:
    'Süresi bilinen {counted} kayda dayanır (yeniden izlemeler dahil). Hesaba katılmayan: süresi olmayan {excluded} kayıt. Karşılaştırma süreleri TMDB kaynaklıdır.',
  karsilastirma_titanic: 'Titanic’i',
  karsilastirma_star_wars_original: 'orijinal Star Wars üçlemesini',
  karsilastirma_godfather_trilogy: 'Baba üçlemesini',
  karsilastirma_lotr_trilogy: 'Yüzüklerin Efendisi üçlemesini (sinema sürümleri)',
  karsilastirma_harry_potter_saga: 'Harry Potter serisinin tamamını',
  grafik_sure_etiket: 'Toplam izleme süresi ve diğer uzun izleyişlerle karşılaştırma',

  heatmap_baslik_one: '{n} gün film izledin',
  heatmap_baslik_other: '{n} gün film izledin',
  heatmap_seri: 'En uzun seri: art arda {days} gün, {start} – {end}.',
  heatmap_en_cok: 'En yoğun gün: {date}, {n} film.',
  heatmap_en_cok_kisa: 'En yoğun gün: {date}, {n} film, {short} tanesi kısa.',
  heatmap_lejant: 'Koyudan parlağa: o gün film yok, 1, 2, 3 ya da daha fazla film.',
  heatmap_ay_etiket: '{month}',
  heatmap_etiket: 'Takvim ısı haritası: yılın her günü izlenen film sayısı',
  heatmap_tablo_ay: 'Ay',
  heatmap_tablo_film: 'Film',
  heatmap_tablo_gun: 'Aktif gün',

  hafta_baslik: 'En yoğun haftan',
  hafta_ozet_one: 'Tek haftada {n} uzun metraj film ({start} – {end}).',
  hafta_ozet_other: 'Tek haftada {n} uzun metraj film ({start} – {end}).',
  hafta_kisa_one: 'Ayrıca {n} kısa film.',
  hafta_kisa_other: 'Ayrıca {n} kısa film.',
  hafta_lejant: 'Parlak: 40+ dakikalık filmler. Soluk: kısa filmler ya da süresi bilinmeyenler.',
  hafta_dipnot:
    'En yoğun hafta, 40+ dakikalık en çok filmin izlendiği haftadır; kısa filmler ayrıca gösterilir. Yalnızca {year} içindeki günler sayılır; yılın kenarına taşan hafta orada kesilir.',
  hafta_gunler_etiket: 'En yoğun haftanın günlerine göre film sayısı',
  hafta_tablo_gun: 'Gün',
  hafta_tablo_film: 'Film',
  maraton_baslik: 'Maraton günü',
  maraton_ozet: '{date}: {count} film, toplam {sure}.',
  maraton_filmler: 'O gün izlediklerin',
  maraton_diger: '… ve {n} film daha',
  maraton_gun_one: 'Bu yıl {n} maraton günün oldu.',
  maraton_gun_other: 'Bu yıl {n} maraton günün oldu.',
  maraton_etiket: 'En büyük maraton günlerinin süresi',
  maraton_dipnot:
    'Maraton günü: tek günde toplam 5+ saat süre ya da 40+ dakikalık 3+ film. Kısa filmler ve süresi bilinmeyenler film sayısına katılmaz; süresi olmayan {n} film 0 dakika sayılır.',
  sure_hm: '{h} sa {m} dk',
  sure_h: '{h} sa',
  sure_m: '{m} dk',

  mevsim_baslik: '{genre} mevsimin',
  mevsim_ozet: '{month} ayında {count} {genre} filmi izledin; olağan payının {lift} katı.',
  mevsim_ikinci: 'Ayrıca: {month} ayında {genre} ({lift}×).',
  mevsim_etiket: 'Bu türün aylara göre film sayısı',
  mevsim_grafik: 'Aylara göre {genre} filmleri',
  mevsim_vurgu: 'Vurgulanan: {month}, {count} film',
  mevsim_dipnot:
    'Türü bilinen {counted} kayda dayanır; türü olmayan {excluded} kayıt hesaba katılmadı. Bir türün sayılması için o ayda en az 3 film gerekir.',
  mevsim_tablo_ay: 'Ay',
  mevsim_tablo_film: 'Film',

  yas_baslik: 'Ortanca filmin {yil} yaşında',
  yas_yil_one: '{n} yıl',
  yas_yil_other: '{n} yıl',
  yas_hipotetik: 'Bu filmler vizyona girdiğinde 20 yaşında olan biri bugün {age} yaşında olurdu.',
  yas_en_eski: 'En eski: {title} ({year})',
  yas_en_yeni: 'En yeni: {title} ({year})',
  yas_onyil_etiket: 'Çıkış on yılına göre film sayısı',
  yas_onyil: "{decade}'ler",
  yas_dipnot:
    'Çıkış tarihi bilinen {counted} filme dayanır; tarihi olmayan {excluded} film hesaba katılmadı. "Güncel": son 5 yılda çıkmış, bu yıl dahil.',
  yas_guncel_baslik: 'Filmlerinin {pct} kadarı son 5 yıldan',
  yas_guncel_bu_yil_one: 'Bunların {n} tanesi tam da {year} yapımı.',
  yas_guncel_bu_yil_other: 'Bunların {n} tanesi tam da {year} yapımı.',
  yas_guncel_median: 'Ortanca filmin {yil} yaşında.',
  kisa_baslik_one: '{n} kısa film',
  kisa_baslik_other: '{n} kısa film',
  kisa_sure: 'Toplam {sure} film ediyor.',
  kisa_seri_baslik_one: '{name}: {n} bölüm',
  kisa_seri_baslik_other: '{name}: {n} bölüm',
  kisa_seri_ikinci_one: 'Ayrıca {name}’dan {n} bölüm.',
  kisa_seri_ikinci_other: 'Ayrıca {name}’dan {n} bölüm.',
  kisa_bilinmeyen_one: '{n} bölümün süresi henüz yok, bu yüzden dakikaya katılmadı.',
  kisa_bilinmeyen_other: '{n} bölümün süresi henüz yok, bu yüzden dakikaya katılmadı.',
  kisa_toplam_one: 'Bunun dışında {n} kısa film, toplam {sure}.',
  kisa_toplam_other: 'Bunun dışında {n} kısa film, toplam {sure}.',
  kisa_etiket: 'Kısa filmler',
  kisa_dipnot:
    'Kısa film: 40 dakikadan kısa film; yeniden izlemeler toplamdaki gibi sayılır. Seri: en az 3 farklı filmde ortak olan başlık öneki (“X: …” ya da “X - …”); süresi olmayan {n} kayıt dahil tüm kayıtlarda aranır, süresiz bölümler bölüm sayılır ama dakikaya katılmaz; süresi olmayan kayıtlar hiçbir zaman kısa film sayılmaz.',
  yas_tablo_onyil: 'On yıl',
  yas_tablo_film: 'Film',

  obs_baslik_mainstream: 'Çoğunlukla ana akım',
  obs_baslik_balanced: 'Dengeli bir karışım',
  obs_baslik_niche: 'Derin kazı bölgesi',
  obs_medyan_one: 'İzlediğin ortanca filmin TMDB’de {votes} oyu var.',
  obs_medyan_other: 'İzlediğin ortanca filmin TMDB’de {votes} oyu var.',
  obs_en_nis_one: 'En niş olanı: {title}, {votes} oyla.',
  obs_en_nis_other: 'En niş olanı: {title}, {votes} oyla.',
  obs_olcek_etiket: 'Ortanca filminin TMDB oy sayısı (logaritmik ölçek)',
  obs_dipnot:
    'TMDB oyu olan {counted} filme dayanır; {excluded} film hesaba katılmadı. Oy azsa filmi az kişi puanlamış demektir.',
  obs_olcek_alt: '1 oy',
  obs_olcek_ust: '1 milyon oy',

  hot_baslik: 'Aykırı fikir endeksi',
  hot_ozet: 'TMDB kalabalığından ortalama 10 üzerinden {diff} puan ayrılıyorsun.',
  hot_yon_comert: 'Kalabalıktan daha cömert puanlama eğilimindesin.',
  hot_yon_cimri: 'Kalabalıktan daha cimri puanlama eğilimindesin.',
  hot_yon_denge: 'Puanların kalabalıkla neredeyse aynı yerde.',
  hot_sevdigin: 'Herkesten çok sevdiğin',
  hot_begenmedigin_classic: 'Klasik ama sana göre değil',
  hot_begenmedigin_crowd: 'Kalabalığın sevdiği ama sana göre değil',
  hot_film_ozet: 'Sen: {rating} ★ · TMDB: {avg}/10 ({votes} oy)',
  hot_dipnot:
    'TMDB’de 100+ oyu olan, puanladığın {eligible} filme dayanır (yıldızın × 2, TMDB ortalamasına karşı). Hesaba katılmayan: {unrated} puansız, {no_tmdb} TMDB verisi olmayan, {low_votes} 100’den az oyu olan.',
  hot_etiket: '0 ile 100 arası aykırı fikir endeksi',

  ulke_baslik: '{countries} ülke, {languages} dil',
  ulke_baslik_tek: '{countries} ülke',
  ulke_en_cok: 'En çok film {country} yapımı ({n}).',
  ulke_harita_etiket: 'Her ülkeden izlenen film sayısına göre renklenen dünya haritası',
  ulke_liste: 'En çok ülkeler',
  dil_liste: 'En çok diller',
  ulke_film_one: '{n} film',
  ulke_film_other: '{n} film',
  ulke_dipnot:
    'Ülkeler: yapım ülkesi bilinen {c} film (veri yok: {cx}); diller: özgün dili bilinen {l} film (veri yok: {lx}, hesaba katılmadı). Ortak yapım her ülkeye sayılır.',

  kisi_baslik: 'Yılın yüzleri',
  kisi_yonetmen: 'Yılın yönetmeni',
  kisi_oyuncu: 'Yılın oyuncusu',
  kisi_film_one: '{n} film',
  kisi_film_other: '{n} film',
  kisi_ort: 'ortalama puan {avg} ★',
  kisi_ort_yok: 'puan yok',
  kisi_dipnot:
    'En çok film izlenen kazanır; eşitlikte ortalama puanı yüksek olan. Oyuncu yalnızca ilk 5 billing’de sayılır. En az 2 film gerekir.',

  odul_baslik: 'Ödül töreni',
  odul_yilin_filmi: 'Yılın filmi',
  odul_hayal_kirikligi: 'Yılın hayal kırıklığı',
  odul_en_uzun_yolculuk: 'En uzun yolculuk',
  odul_en_kisa: 'En kısa izleyiş',
  odul_en_eski: 'En eski film',
  odul_yilin_yonetmeni: 'Yılın yönetmeni',
  odul_yilin_oyuncusu: 'Yılın oyuncusu',
  odul_gerekce_film: '{rating} ★ verdin',
  odul_gerekce_film_begeni: '{rating} ★ verdin ve beğendin',
  odul_gerekce_hayal: '{rating} ★ verdin, TMDB {avg}',
  odul_gerekce_sure: '{sure}',
  odul_gerekce_eski: 'Çıkış: {date}',
  odul_gerekce_kisi: '{n} film · {ort}',
  odul_dipnot:
    'Ödüller bu sırayla dağıtılır ve bir film en fazla bir ödül alır. Eşitlikler kurala göre bozulur (beğeni, sonra TMDB ile en büyük fark, sonra en erken izleme). En kısa izleyiş yalnızca 40+ dakikalık filmlere bakar ({short} kısa film dışarıda). Hesaba katılmayan: {unrated} puansız, {no_runtime} süresi olmayan, {no_release_date} çıkış tarihi olmayan.',

  mozaik_baslik: 'Yılın posterlerle',
  mozaik_etiket: 'İzlediğin her filmin posteri, renge göre sıralı',
  mozaik_posterisiz_one: '+{n} film posterleri olmadan',
  mozaik_posterisiz_other: '+{n} film posterleri olmadan',
  palet_baslik: 'Yılın renkleri',
  palet_etiket: 'Yılının beş rengi',
  palet_oy_one: '{n} film',
  palet_oy_other: '{n} film',
  palet_ornek: 'örn. {film}',
  palet_tablo_renk: 'Renk',
  palet_tablo_film: 'Film',
  palet_tablo_ornek: 'Örnek',
  mozaik_dipnot:
    'Posterler TMDB’den gelir ve en baskın renklerine göre sıralanır (çok koyu, çok açık ve gri pikseller sayılmaz): önce renkliler ton, sonra açıklığa göre; sonra gri olanlar; posteri olmayan filmler ({none}) mozaiğe girmez. Beş renk: her film baskın rengiyle bir kez oy verir, benzer tonlar gruplanır, en çok oy alan beş grup bir örnek filmle gösterilir. {voters} film oy verdi; {gray} gri ve {nocolor} renksiz film vermedi.',

  ag_baslik: 'Film çevren',
  ag_ozet: '{people} isim, aralarında {links} bağlantı.',
  ag_dusen_one: 'Etiketler okunaklı kalsın diye en az bağlantılı {n} isim çıkarıldı.',
  ag_dusen_other: 'Etiketler okunaklı kalsın diye en az bağlantılı {n} isim çıkarıldı.',
  ag_etiket: 'Yılında filmleri ortak olan yönetmen ve oyuncuların ağı',
  ag_lejant_yonetmen: 'Yönetmen',
  ag_lejant_oyuncu: 'Oyuncu',
  ag_lejant_vurgu: 'Halkalı: yılın yönetmeni ve oyuncusu',
  ag_en_guclu: 'En güçlü bağlantılar',
  ag_baglanti_one: '{a} ve {b}: birlikte {n} film',
  ag_baglanti_other: '{a} ve {b}: birlikte {n} film',
  ag_tablo_kisi: 'Kişi',
  ag_tablo_rol: 'Rol',
  ag_tablo_film: 'Film',
  ag_tablo_baglanti: 'Bağlantı',
  ag_rol_director: 'yönetmen',
  ag_rol_actor: 'oyuncu',
  ag_dipnot:
    'Noktalar bu yıl en az 2 filmi olan yönetmenler ve en az 2 filmde ilk 5 oyuncu arasında yer alan oyunculardır; çizgi, iki kişinin ortak bir filmi olduğunu, kalın çizgi daha çok ortak film olduğunu gösterir. En çok 30 kişi çizilir (en çok bağlantısı olan önce); yerleşim bir kez hesaplanır, hareket etmez.',

  tmdb_atif: 'Bu web sitesi TMDB ve TMDB API’lerini kullanır; ancak TMDB tarafından onaylanmamış, sertifikalandırılmamış veya başka şekilde tasdik edilmemiştir.',
  tmdb_atif_resmi: 'This website uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.',
  tmdb_logo_alt: 'TMDB logosu',
  marka: 'Final Cut',
  marka_by: 'by gokturkfulser.com',

  kapanis_baslik: '{year} özeti',
  kapanis_film: 'film',
  kapanis_saat: 'saat',
  kapanis_seri: 'günlük seri',
  kapanis_ulke: 'ülke',
  kapanis_hot: 'aykırı fikir endeksi',
  kapanis_yas: 'ortanca film yaşı',
  kapanis_guncel: 'son 5 yıldan',
  kapanis_basa: 'Baştan başla',
  kapanis_ham: 'Ham veriyi gör',
  paylas_baslik: 'Yılını paylaş',
  paylas_kart_ozet: 'Özet',
  paylas_kart_mozaik: 'Posterler',
  paylas_kart_oduller: 'Ödüller',
  paylas_dugme: 'Paylaş',
  paylas_hazirlaniyor: 'Görsel hazırlanıyor…',
  paylas_paylasildi: 'Paylaşıldı.',
  paylas_indirildi: 'Görsel dosyası olarak kaydedildi.',
  paylas_hata: 'Görsel oluşturulamadı. Biraz sonra yeniden dene.',
  paylas_onizleme_alt: 'Paylaşım görselinin önizlemesi',
  kart_alan: 'finalcut.gokturkfulser.com',

  ham_baslik: 'Ham veri · {etiket}',
  ham_ozet_baslik: 'Özet',
  ham_dagilim: 'Puan dağılımı (kayıt sayısı)',
  ham_puansiz: 'puansız',
  ham_eslesmeyen: 'TMDB eşleşmesi olmayan filmler ({n})',
  ham_hepsi_eslesti: 'Hepsi eşleşti.',
  ham_aday: 'en iyi aday: {title}, güven %{pct} (eşik %70; eşleşme sayılmadı)',
  ham_aday_yok: 'aday yok',
  ham_yil_yok: 'yıl yok',
  ham_g_kayit: 'Günlük kaydı (toplam film)',
  ham_g_benzersiz: 'Benzersiz film',
  ham_g_rewatch: 'Yeniden izleme',
  ham_g_yorum: 'Yorumlu kayıt',
  ham_g_puanli: 'Puanlı kayıt',
  ham_g_begeni: 'Beğenilen kayıt',
  ham_g_begeni_yok: 'bilinmiyor (scrape beğeniyi göstermez)',
  ham_g_sure: 'Toplam süre (TMDB)',
  ham_g_sure_eksik: '{n} kayıtta süre yok',
  ham_g_watchlist: 'Watchlist',
  ham_g_watchlist_yok: 'ZIP ile görünür (scrape watchlist almaz)',
  ham_g_kaynak: 'Kaynak',
  ham_g_kaynak_deger: 'günlük: {diary} · watchlist: {watchlist}',
  ham_tablo: 'Günlük ({n} satır)',
  ham_tablo_etiket: 'Günlük tablosu',
  ham_kolon_tarih: 'Tarih',
  ham_kolon_film: 'Film',
  ham_kolon_yil: 'Yıl',
  ham_kolon_puan: 'Puan',
  ham_kolon_yeniden: 'Yeniden',
  ham_kolon_begeni: 'Beğeni',
  ham_kolon_yorum: 'Yorum',
  ham_kolon_etiket: 'Etiketler',
  ham_kolon_kaynak: 'Kaynak',
  ham_kolon_tmdb: 'TMDB',
  ham_kolon_sure: 'Süre',
  ham_evet: 'evet',
  ham_var: 'var',
  ham_arama: 'arama %{pct}',
  ham_story_link: '← Hikâyeye dön',
};

export const metinler: Record<Dil, Record<Anahtar, string>> = { en, tr };

export const DIL: Dil = document.documentElement.lang === 'tr' ? 'tr' : 'en';
export const LOCALE = DIL === 'tr' ? 'tr-TR' : 'en-US';

type Parametre = Record<string, string | number>;

const varMi = (k: string): k is Anahtar => k in en;

export function sayi(n: number, secenek?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(LOCALE, secenek).format(n);
}

export function t(anahtar: Anahtar, p?: Parametre): string {
  const ham: string = metinler[DIL][anahtar];
  return p ? ham.replace(/\{(\w+)\}/g, (_, k: string) => String(p[k] ?? `{${k}}`)) : ham;
}

type Temel<K> = K extends `${infer B}_other` ? B : never;
const cogul = new Intl.PluralRules(LOCALE);

/** Çoğul seçimi: `<ad>_one` / `<ad>_other`; {n} otomatik biçimlenir. */
export function tn(temel: Temel<Anahtar>, n: number, p?: Parametre): string {
  const kural = cogul.select(n) === 'one' ? 'one' : 'other';
  return t(`${temel}_${kural}` as Anahtar, { n: sayi(n), ...p });
}

/** Kod -> metin (bilinmeyen kod genel metne düşer). */
export function hataMetni(kod: string | null | undefined, p?: Parametre): string {
  const k = `hata_${kod ?? ''}`;
  return t(varMi(k) ? k : 'hata_bilinmeyen', p);
}

export function asamaMetni(kod: string, current: number | null, total: number | null): string {
  const k = `asama_${kod}`;
  return t(varMi(k) ? k : 'asama_queued', { current: current ?? 0, total: total ?? 0 });
}

export function karsilastirmaAdi(anahtar: string): string {
  const k = `karsilastirma_${anahtar}`;
  return varMi(k) ? t(k) : anahtar;
}

/** Türkçe'de i/İ, ı/I doğru olsun diye yerel büyük harf. */
export const buyuk = (metin: string): string => metin.toLocaleUpperCase(LOCALE);

// TMDB tür adları (İngilizce, /movie/{id} varsayılanı) -> arayüz dili
const TURLER: Record<string, { en: string; tr: string }> = {
  Action: { en: 'Action', tr: 'Aksiyon' },
  Adventure: { en: 'Adventure', tr: 'Macera' },
  Animation: { en: 'Animation', tr: 'Animasyon' },
  Comedy: { en: 'Comedy', tr: 'Komedi' },
  Crime: { en: 'Crime', tr: 'Suç' },
  Documentary: { en: 'Documentary', tr: 'Belgesel' },
  Drama: { en: 'Drama', tr: 'Dram' },
  Family: { en: 'Family', tr: 'Aile' },
  Fantasy: { en: 'Fantasy', tr: 'Fantastik' },
  History: { en: 'History', tr: 'Tarih' },
  Horror: { en: 'Horror', tr: 'Korku' },
  Music: { en: 'Music', tr: 'Müzik' },
  Mystery: { en: 'Mystery', tr: 'Gizem' },
  Romance: { en: 'Romance', tr: 'Romantik' },
  'Science Fiction': { en: 'Science Fiction', tr: 'Bilim Kurgu' },
  'TV Movie': { en: 'TV Movie', tr: 'TV Filmi' },
  Thriller: { en: 'Thriller', tr: 'Gerilim' },
  War: { en: 'War', tr: 'Savaş' },
  Western: { en: 'Western', tr: 'Vahşi Batı' },
};

export const turAdi = (ad: string): string => TURLER[ad]?.[DIL] ?? ad;
