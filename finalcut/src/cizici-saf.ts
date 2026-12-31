// Çizicinin saf (DOM'suz, testli) hesapları.
export type Dik = { x: number; y: number; w: number; h: number };

/** object-fit: cover: kaynaktan hangi dikdörtgen alınır (ortalı). */
export function kaplaKaynak(gw: number, gh: number, w: number, h: number): Dik {
  const oran = Math.max(w / gw, h / gh);
  const sw = w / oran;
  const sh = h / oran;
  return { x: (gw - sw) / 2, y: (gh - sh) / 2, w: sw, h: sh };
}

/** preserveAspectRatio="xMidYMid meet": viewBox'ı kutuya sığdıran ölçek ve kaydırma. */
export function sigdirKutu(vb: Dik, k: Dik): { olcek: number; x: number; y: number } {
  const olcek = Math.min(k.w / vb.w, k.h / vb.h);
  return { olcek, x: k.x + (k.w - vb.w * olcek) / 2 - vb.x * olcek, y: k.y + (k.h - vb.h * olcek) / 2 - vb.y * olcek };
}

/** Hesaplanmış renk -> her canvas'ın anladığı biçim (`color(srgb r g b / a)` color-mix'ten gelir). Saydamsa null. */
export function renkCoz(c: string): string | null {
  if (!c || c === 'none' || c === 'transparent') return null;
  const m = /^color\(srgb ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+)(?: \/ ([\d.e+-]+))?\)$/.exec(c);
  if (m) {
    const a = m[4] === undefined ? 1 : Number(m[4]);
    if (a === 0) return null;
    const k = [m[1], m[2], m[3]].map((v) => Math.round(Math.min(1, Math.max(0, Number(v))) * 255));
    return `rgba(${k.join(', ')}, ${a})`;
  }
  return /^rgba\(.*,\s*0\)$/.test(c) ? null : c;
}

/** Üst düzey virgüllerden böler (rgba(...) içindekilere dokunmaz). */
export function virguldenBol(s: string): string[] {
  const p: string[] = [];
  let d = 0;
  let b = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') d++;
    else if (s[i] === ')') d--;
    else if (s[i] === ',' && d === 0) {
      p.push(s.slice(b, i).trim());
      b = i + 1;
    }
  }
  p.push(s.slice(b).trim());
  return p;
}

export type Serit = { renk: string; bas: number; son: number };

/** Yalnızca perdenin kullandığı biçim: 90 derece, sert geçişli tekrar eden şeritler. Tanınmayan biçimde null. */
export function seritliZemin(bg: string): Serit[] | null {
  const m = /^repeating-linear-gradient\(90deg, (.*)\)$/.exec(virguldenBol(bg)[0]); // ilk katman; zemin rengi ayrı okunur
  if (!m) return null;
  // tarayıcı "renk a b" durağını "renk a, renk b" olarak da yazabilir: hepsi tekil duraklara açılır
  const durak: { renk: string; yer: number }[] = [];
  for (const parca of virguldenBol(m[1])) {
    const r = /^(.*\)|#\w+|\w+) ([\d.]+)px(?: ([\d.]+)px)?$/.exec(parca);
    if (!r) return null;
    durak.push({ renk: r[1], yer: Number(r[2]) });
    if (r[3]) durak.push({ renk: r[1], yer: Number(r[3]) });
  }
  const sonuc: Serit[] = [];
  for (let i = 0; i + 1 < durak.length; i += 2) {
    if (durak[i].renk !== durak[i + 1].renk) return null; // yumuşak geçiş desteklenmez
    sonuc.push({ renk: durak[i].renk, bas: durak[i].yer, son: durak[i + 1].yer });
  }
  return sonuc;
}

export type Golge = { renk: string; x: number; y: number; bulanik: number; yayilma: number };

/** Hesaplanmış box-shadow / text-shadow / drop-shadow: "rgba(...) 0px 2px 14px [0px]". İlk gölge. */
export function golgeCoz(s: string): Golge | null {
  if (!s || s === 'none') return null;
  const g = virguldenBol(/^drop-shadow\((.*)\)$/.exec(s)?.[1] ?? s)[0];
  const m = /^(.*?\)|#\w+)\s+([-\d.]+)px ([-\d.]+)px ([-\d.]+)px(?: ([-\d.]+)px)?$/.exec(g);
  if (!m) return null;
  return { renk: m[1], x: Number(m[2]), y: Number(m[3]), bulanik: Number(m[4]), yayilma: Number(m[5] ?? 0) };
}
