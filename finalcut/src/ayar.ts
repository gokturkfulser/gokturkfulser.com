// Servis ayarları (GET /config). Güvenli varsayılan: okunamazsa scrape KAPALI (ZIP sekmesi açık).
// Sunucu yalnızca makine değeri döndürür; metinler metinler.ts'te.

export type ServisAyari = { scrapeAcik: boolean };

export const GUVENLI_AYAR: ServisAyari = { scrapeAcik: false };

/** Yanıt gövdesini ayara çevirir: yalnızca `scrape_enabled === true` scrape'i açar. */
export function ayarCoz(govde: unknown): ServisAyari {
  if (typeof govde === 'object' && govde !== null && 'scrape_enabled' in govde) {
    return { scrapeAcik: (govde as { scrape_enabled: unknown }).scrape_enabled === true };
  }
  return GUVENLI_AYAR;
}
