// Sayfa yollarının tek kaynağı (Worker ve testler; istemci aynı kuralları src/yollar.ts'te uygular).
// Gerçek yollar: /, /import/<id>, /u/<kullanici>/<yil>[/ham], /z/<id>/<yil>[/ham]; Türkçe aynıları /tr/ önekiyle.
// Başka her yol gerçek 404'tür. Kanonik biçim: sonda eğik çizgi yok (yalnızca / ve /tr/ hariç).

/** Letterboxd export sayfası; `/export` buraya 302 verir (Worker modülü işleyici dışında export alamaz, bu yüzden burada). */
export const EXPORT_HEDEF = 'https://letterboxd.com/settings/data/';

export type Dil = 'en' | 'tr';

export type Rota =
  | { tur: 'ana'; dil: Dil; kanonik: string }
  | { tur: 'import'; dil: Dil; anahtar: string; kanonik: string }
  | { tur: 'story' | 'ham'; dil: Dil; kaynak: 'u' | 'z'; anahtar: string; yil: number; kanonik: string };

export type YolSonucu = { tip: 'sayfa'; rota: Rota } | { tip: 'yonlendir'; konum: string } | { tip: 'yok' };

const KULLANICI = /^[A-Za-z0-9_-]{1,40}$/;
const KIMLIK = /^[A-Za-z0-9_-]{8,64}$/; // token_urlsafe: harf, rakam, _ ve -
const YIL = /^(19|20)\d{2}$/;

export function rotaCoz(yol: string): YolSonucu {
  if (!yol.startsWith('/')) return { tip: 'yok' };
  if (yol === '/tr') return { tip: 'yonlendir', konum: '/tr/' };
  let dil: Dil = 'en';
  let govde = yol;
  if (yol === '/tr/' || yol.startsWith('/tr/')) {
    dil = 'tr';
    govde = yol.slice(3); // '/…'
  }
  const onek = dil === 'tr' ? '/tr' : '';
  if (govde === '/') return { tip: 'sayfa', rota: { tur: 'ana', dil, kanonik: dil === 'tr' ? '/tr/' : '/' } };

  // Sondaki tek eğik çizgi kanonik biçime yönlendirilir.
  if (govde.endsWith('/')) {
    const temiz = govde.slice(0, -1);
    const sonuc = rotaCoz(onek + temiz);
    return sonuc.tip === 'sayfa' ? { tip: 'yonlendir', konum: sonuc.rota.kanonik } : { tip: 'yok' };
  }

  const p = govde.split('/').slice(1);
  if (p.some((x) => x === '')) return { tip: 'yok' };

  if (p[0] === 'import' && p.length === 2 && KIMLIK.test(p[1])) {
    return { tip: 'sayfa', rota: { tur: 'import', dil, anahtar: p[1], kanonik: `${onek}/import/${p[1]}` } };
  }
  if ((p[0] === 'u' || p[0] === 'z') && (p.length === 3 || (p.length === 4 && p[3] === 'ham'))) {
    const kaynak = p[0];
    const anahtar = p[1];
    if (!(kaynak === 'u' ? KULLANICI : KIMLIK).test(anahtar) || !YIL.test(p[2])) return { tip: 'yok' };
    const tur = p.length === 4 ? 'ham' : 'story';
    return {
      tip: 'sayfa',
      rota: { tur, dil, kaynak, anahtar, yil: Number(p[2]), kanonik: `${onek}/${kaynak}/${anahtar}/${p[2]}${tur === 'ham' ? '/ham' : ''}` },
    };
  }
  return { tip: 'yok' };
}

/** Aynı sayfanın öbür dildeki yolu. */
export function digerDilYolu(kanonik: string, dil: Dil): string {
  if (dil === 'tr') return kanonik === '/tr/' ? '/' : kanonik.replace(/^\/tr/, '');
  return kanonik === '/' ? '/tr/' : `/tr${kanonik}`;
}
