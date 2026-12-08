"""Tüm eşikler ve sabitler tek yerde. Değiştirirsen ilgili pytest'leri ve README'yi güncelle."""

# --- genel ---
# Kullanıcının puanı 0,5–5 yıldızdır; TMDB vote_average 0–10. Karşılaştırma için puan × 2.
PUAN_CARPANI = 2

# --- kısa film ---
# runtime < KISA_ESIK_DK = "kısa", >= "uzun"; runtime bilinmiyorsa (None/0) "bilinmiyor"
# (ne kısa ne uzun). Heatmap, toplam film sayısı ve toplam süre kısaları DAHİL sayar; maraton
# sayısı, en yoğun gün/hafta yalnızca uzun filmleri sayar (kısa/bilinmeyen sayıları ayrıca verilir).
KISA_ESIK_DK = 40
KISA_MIN_FILM = 3  # kisa_filmler bulgusu için en az bu kadar kısa kayıt
KISA_SERI_MIN_KAYIT = 3  # "X: ..." / "X - ..." öneki için en az bu kadar farklı kısa film

# --- heatmap ---
HEATMAP_MIN_KAYIT = 5

# --- en_uzun_seri ---
SERI_MIN_GUN = 2  # 1 günlük "seri" anlamlı değil

# --- en_yogun_hafta ---
HAFTA_MIN_FILM = 3

# --- maraton_gunleri (iki koşuldan biri yeter) ---
MARATON_MIN_FILM = 3  # günde en az bu kadar UZUN (>= KISA_ESIK_DK) film
MARATON_MIN_DAKIKA = 300  # günün bilinen runtime toplamı (kısalar dahil)

# --- toplam_sure ---
TOPLAM_MIN_DAKIKA = 60
# Karşılaştırmalar: (anahtar, dakika). Süreler TMDB /movie/{id} runtime alanından alındı
# (2026-12-08, TMDB'nin sinema sürümü süreleri); toplam = filmlerin süreleri toplamı.
KARSILASTIRMALAR: tuple[tuple[str, int], ...] = (
    ("titanic", 194),  # Titanic (TMDB 597): 194
    ("star_wars_original", 377),  # 11: 121 + 1891: 124 + 1892: 132
    ("godfather_trilogy", 539),  # 238: 175 + 240: 202 + 242: 162
    ("lotr_trilogy", 559),  # 120: 179 + 121: 179 + 122: 201 (sinema sürümü)
    ("harry_potter_saga", 1178),  # 671: 152 + 672: 161 + 673: 141 + 674: 157 + 675: 138
    # + 767: 153 + 12444: 146 + 12445: 130
)

# --- mevsimsellik ---
MEVSIM_MIN_KAYIT = 20  # türü bilinen kayıt sayısı (tür etiketi sayımı değil)
MEVSIM_AYDA_MIN_FILM = 3  # o ayda o türden en az bu kadar film
MEVSIM_MIN_LIFT = 1.3  # bunun altı "öne çıkan" sayılmaz
MEVSIM_MAX_BULGU = 2

# --- hot_take ---
HOT_MIN_OY = 100  # vote_count >= (puan karşılaştırması için)
HOT_MIN_FILM = 10  # endeks için en az bu kadar uygun film
# Endeks = ortalama |fark| / HOT_TAM_FARK × 100 (100 ile sınırlı). Fark = puan × 2 − vote_average
# (0–10 ölçeği). Ortalama 3 puanlık sapma = 100 ("TMDB ile hiç aynı fikirde değilsin").
HOT_TAM_FARK = 3.0
HOT_NOTABLE_FARK = 1.0  # sevdigin_kotu_film / hayal_kirikligi için en az |fark|
KLASIK_MIN_ORTALAMA = 7.5
KLASIK_MIN_OY = 1000
# Bundan yeni film "klasik" değil "crowd_favorite" (kalabalığın sevdiği) sayılır.
KLASIK_MIN_YAS = 15

# --- obscurity ---
OBS_MIN_FILM = 10
# Medyan log10(vote_count): >= MAINSTREAM -> mainstream; < NICHE -> niche; arası balanced.
OBS_MAINSTREAM_LOG = 3.9  # ~ 8 000 oy
OBS_NICHE_LOG = 3.0  # 1 000 oy

# --- sinema_yasi ---
SINEMA_MIN_FILM = 10  # çıkış tarihi bilinen benzersiz film
SINEMA_VIZYON_YASI = 20  # "vizyona girdiğinde 20 yaşında izleyen biri"
# Medyan yaş < SINEMA_GUNCEL_ESIK ise çerçeve "guncel" (son N yılın payı), değilse "yas".
SINEMA_GUNCEL_ESIK = 5
SINEMA_GUNCEL_YIL = 5  # "son 5 yıl": izleme yılı − çıkış yılı < 5

# --- ulkeler / diller ---
ULKE_MIN_FILM = 5

# --- oduller ---
ODUL_KISI_MIN_FILM = 2  # kisiler (yönetmen/oyuncu) için en az bu kadar film
OYUNCU_BILLING = 5  # yalnızca billing sırası ilk N oyuncu

# --- poster_mozaik ---
MOZAIK_MIN_POSTER = 6  # posteri bilinen en az bu kadar benzersiz film, yoksa slayt yok
# Sıralama anahtarı: (grup, ton kovası, açıklık, slug). Grup 0 = renkli poster, 1 = gri/renksiz
# (poster var, renk yok ya da baskın renk gri), 2 = posteri olmayan. Ton kovası = ton // 30°
# (12 kova); kova içinde açıklık çift kovada artan, tek kovada azalan (yılan düzeni).
MOZAIK_TON_DILIMI = 30
MOZAIK_KOVA = 12
MOZAIK_GRI_DOYGUNLUK = 0.15  # baskın rengin doygunluğu bunun altındaysa gri sayılır

# --- yilin_paleti ---
# Algoritma: her film TEK oy verir, oyu = posterinin baskın rengi (poster başına hesap:
# app/posters.py, çok koyu/açık/gri pikseller sayılmaz). Baskın rengi gri (poster_gray ya da
# doygunluk < MOZAIK_GRI_DOYGUNLUK) olan filmler oy vermez. Oylar kovalanır: ton 30°'lik 12 dilim
# x açıklık 2 bant (L < 0.5 koyu, >= 0.5 açık) = 24 kova. En çok oy alan PALET_RENK kova
# (eşitlikte kova anahtarı) paleti oluşturur; kovanın rengi üyelerinin RGB ortalaması, örnek film
# = baskın rengi bu ortalamaya en yakın üye (eşitlikte slug). Oy veren film < PALET_MIN_FILM ya da
# palet < PALET_MIN_RENK renk ise palet yok (None).
PALET_RENK = 5
PALET_MIN_FILM = 5
PALET_MIN_RENK = 3
PALET_TON_DILIMI = 30
PALET_ACIKLIK_BANDI = 0.5

# --- ag (yönetmen/oyuncu ağı) ---
# Düğüm: yıl içinde en az AG_YONETMEN_MIN_FILM filmin yönetmeni olan kişi ve billing sırası ilk
# OYUNCU_BILLING olan, en az AG_OYUNCU_MIN_FILM filmde görünen oyuncu. Kenar: iki düğümün aynı
# filmde birlikte bulunması; ağırlık = ortak benzersiz film sayısı. Birden çok roldeki kişi tek
# düğümdür (yönetmen koşulunu sağlıyorsa rol "director"). En çok AG_MAX_DUGUM düğüm: tam
# graftaki komşu sayısına (sonra film sayısına, sonra ada) göre seçilir; seçim sonrası kenarsız
# kalanlar çıkar. Bağlı düğüm < AG_MIN_DUGUM ise ağ yok (None).
AG_YONETMEN_MIN_FILM = 2
AG_OYUNCU_MIN_FILM = 2
AG_MAX_DUGUM = 30
AG_MIN_DUGUM = 5
AG_EN_GUCLU = 5  # metin karşılığındaki bağlantı sayısı

# --- renk adları (yilin_paleti.colors[].name) ---
# Palet renginin adı: aşağıdaki ELLE seçilmiş listeden CIE Lab (D65) uzayında en yakın olan
# (Öklid, eşitlikte anahtar sırası). Anahtar küçük harf ascii'dir; metni arayüz sözlüğünden çevirir.
# Liste sinema afişi paletlerine göre seçildi: soluk/doygun tonlar, çok sayıda kahve-pas-hardal ve
# mavi-yeşil ailesi, nötrler. Yeni renk eklerken anahtarı arayüz sözlüğüne de ekle.
RENK_ADLARI: tuple[tuple[str, str], ...] = (
    ("black", "#0d0d0f"),
    ("charcoal", "#2d2f33"),
    ("slate", "#4b5563"),
    ("grey", "#8a8d91"),
    ("silver", "#c0c3c7"),
    ("white", "#f4f2ee"),
    ("ivory", "#ece3cf"),
    ("cream", "#f0e1b4"),
    ("straw", "#dcc372"),
    ("yellow", "#f0cb2e"),
    ("mustard", "#c9971c"),
    ("amber", "#e8a317"),
    ("gold", "#b8862b"),
    ("sand", "#c8b08a"),
    ("tan", "#a47c52"),
    ("peach", "#f0a67c"),
    ("orange", "#e8741c"),
    ("terracotta", "#c76a4b"),
    ("copper", "#a85a2f"),
    ("rust", "#a3401f"),
    ("coral", "#e5604f"),
    ("red", "#c42a2c"),
    ("crimson", "#92192e"),
    ("burgundy", "#5c1a26"),
    ("wine", "#6e2145"),
    ("brown", "#5a3b27"),
    ("chocolate", "#33211a"),
    ("pink", "#e57aa6"),
    ("rose", "#c9788a"),
    ("magenta", "#a62d7d"),
    ("mauve", "#8b6279"),
    ("plum", "#55294f"),
    ("lavender", "#b2a4d4"),
    ("violet", "#6c4ca6"),
    ("indigo", "#35306f"),
    ("navy", "#1b2b52"),
    ("midnight", "#101828"),
    ("cobalt", "#2b57b5"),
    ("denim", "#46648c"),
    ("sky", "#6fa6d6"),
    ("harbour", "#3f7186"),
    ("powder", "#a9c1d8"),
    ("turquoise", "#2ca59d"),
    ("teal", "#1f6a68"),
    ("petrol", "#173e4b"),
    ("sage", "#97a88c"),
    ("green", "#3f8a47"),
    ("moss", "#5d7634"),
    ("olive", "#6b6a2e"),
    ("forest", "#1d4430"),
    ("bottle", "#0f2f26"),
    ("espresso", "#2b1a12"),
    ("tobacco", "#7a5230"),
    ("oxblood", "#4a0d14"),
    ("blush", "#f2c9c0"),
    ("ink", "#0b2545"),
    ("khaki", "#b5a76b"),
    ("lime", "#a8c23a"),
    ("mint", "#a5d6b7"),
    ("jade", "#2a8a6a"),
    ("periwinkle", "#8e9fe0"),
    ("orchid", "#b565a7"),
    ("raspberry", "#b3245f"),
    ("stone", "#9c9486"),
    ("bone", "#d9d0bc"),
    ("ochre", "#d19a2e"),
    ("clay", "#b5826a"),
)

# --- favoriler ---
# Yılın en çok FAVORI_MAX favorisi: puanlı ve afişi olan filmler (film başına tek kayıt: en yüksek
# puanlı kayıt, eşitlikte en son izleme). Sıra: puan (çoktan aza), eşitlikte beğenilmiş olan önce,
# sonra |puan × 2 − vote_average| büyük olan (farkı olmayan sona), sonra izleme tarihi (erken
# önce), sonra slug. Uygun film < FAVORI_MIN ise favoriler yok (None). `diff` yalnızca
# vote_count >= HOT_MIN_OY olan filmlerde hesaplanır (hot_take ile aynı kural), yoksa None.
FAVORI_MAX = 5
FAVORI_MIN = 3
# Bu puanın altındaki film favori sayılmaz.
FAVORI_MIN_PUAN = 3.5

# --- jenerik ---
# Yılın benzersiz filmlerine göre en çok JENERIK_MAX yönetmen ve oyuncu (film sayısı çoktan aza,
# eşitlikte ad). Oyuncu: yalnızca billing sırası ilk OYUNCU_BILLING. İkisi de boşsa jenerik yok.
JENERIK_MAX = 12
