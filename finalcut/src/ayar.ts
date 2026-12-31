// Servis ayarları (GET /config). Güvenli varsayılan: okunamazsa scrape KAPALI (ZIP sekmesi açık).
// Sunucu yalnızca makine değeri döndürür; metinler metinler.ts'te.

/** Kullanım sayacı; servis yalnızca eşik (50) aşılınca gönderir. */
export type Kullanim = { hikaye: number; film: number };
export type ServisAyari = { scrapeAcik: boolean; kullanim: Kullanim | null };

export const GUVENLI_AYAR: ServisAyari = { scrapeAcik: false, kullanim: null };

function kullanimCoz(u: unknown): Kullanim | null {
  const { stories, films } = (typeof u === 'object' && u !== null ? u : {}) as { stories?: unknown; films?: unknown };
  return typeof stories === 'number' && typeof films === 'number' && stories > 0 && films > 0 ? { hikaye: stories, film: films } : null;
}

/** Yanıt gövdesini ayara çevirir: yalnızca `scrape_enabled === true` scrape'i açar. */
export function ayarCoz(govde: unknown): ServisAyari {
  if (typeof govde === 'object' && govde !== null && 'scrape_enabled' in govde) {
    const g = govde as { scrape_enabled: unknown; usage?: unknown };
    return { scrapeAcik: g.scrape_enabled === true, kullanim: kullanimCoz(g.usage) };
  }
  return GUVENLI_AYAR;
}
