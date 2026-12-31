// DOM -> Canvas çizici. Genel amaçlı DEĞİL: yalnızca story slaytlarında geçen CSS'i bilir (kutu, kenarlık, yuvarlak köşe,
// kırpma, z-index, transform, opacity, gölge, perde şeritleri, görsel, SVG rect/circle/path/text, metin). Ekran görüntüsü
// ya da foreignObject yoktur: CSP (img-src'ta data:/blob: yok) ve Safari izin vermez.
//
// İki aşama: `olc()` DOM'u transformsuz ölçer ve bir ağaç çıkarır; `ciz()` yalnızca hareketli öğelerin transform /
// opacity / visibility / dash değerlerini yeniden okuyup ağacı çizer. DOM değişince ağaç yenilenir.
import { golgeCoz, kaplaKaynak, renkCoz, seritliZemin, sigdirKutu, type Dik, type Golge, type Serit } from './cizici-saf.ts';

type Ctx = CanvasRenderingContext2D;

const ATLA = '.sr-only, .bilgi, .odul-ipucu, script';

type Harf = { m: string; x: number; y: number };
type Metin = { harfler: Harf[]; font: string; renk: string; golge: Golge | null };

type Dugum = {
  el: Element;
  svg: boolean;
  k: Dik; // sahneye göre, transformsuz (SVG içinde: kullanıcı birimi)
  // hareketli değerler
  matris: DOMMatrix | null;
  ox: number;
  oy: number;
  opak: number;
  gorunur: boolean;
  dashOfs: number;
  // durağan stil
  zemin: string | null;
  seritler: Serit[] | null;
  yaricap: number;
  kenar: { w: number; renk: string } | null;
  golge: Golge | null;
  kirp: boolean;
  z: number;
  dolgu: string | null;
  dolguOpak: number;
  cizgi: string | null;
  cizgiOpak: number;
  cizgiKalin: number;
  cizgiUc: CanvasLineCap;
  yol: Path2D | null;
  cevre: number;
  metinler: Metin[];
  cocuklar: Dugum[];
};

const parcala: (m: string) => string[] = (() => {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const b = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    return (m) => Array.from(b.segment(m), (p) => p.segment);
  }
  return (m) => Array.from(m);
})();

const say = (s: string | null | undefined): number => Number.parseFloat(s ?? '') || 0;

export class Cizici {
  private kok: Dugum | null = null;
  private harita = new Map<Element, Dugum>();
  private hareketli = new Set<Element>();
  private kirli = true;
  private gozlemci: MutationObserver;
  private olcuCtx: Ctx;
  private uyarilan = new Set<string>();
  private yedek: HTMLCanvasElement[] = [];

  constructor(
    private sahne: HTMLElement,
    private hedef: HTMLElement,
    private ctx: Ctx,
    private olcek: number,
  ) {
    this.gozlemci = new MutationObserver(() => {
      this.kirli = true;
    });
    this.gozlemci.observe(hedef, { subtree: true, childList: true, characterData: true, attributes: true });
    this.olcuCtx = document.createElement('canvas').getContext('2d')!;
  }

  birak(): void {
    this.gozlemci.disconnect();
    this.kok = null;
    this.harita.clear();
    for (const c of this.yedek) c.width = c.height = 0;
    this.yedek = [];
  }

  /** DOM son çizimden beri değişti mi (yeni görsel beklemek gerekebilir). */
  degisti(): boolean {
    if (this.gozlemci.takeRecords().length > 0) this.kirli = true;
    return this.kirli;
  }

  /** Görsel sonradan yüklendi vb.: ağacı yenilemeye zorlar. */
  kirlet(): void {
    this.kirli = true;
  }

  private uyar(ne: string): void {
    if (!import.meta.env?.DEV || this.uyarilan.has(ne)) return;
    this.uyarilan.add(ne);
    console.warn(`[cizici] desteklenmeyen: ${ne}`);
  }

  // ---------- ölçüm ----------
  private olc(): void {
    this.harita.clear();
    this.sahne.classList.add('disa-olcum'); // tüm transformlar kapalı: ham yerleşim
    const s = this.sahne.getBoundingClientRect();
    this.kok = this.dugum(this.hedef, s, false);
    this.sahne.classList.remove('disa-olcum');
    for (const d of this.harita.values()) this.canli(d);
    this.gozlemci.takeRecords();
    this.kirli = false;
  }

  private dugum(el: Element, s: DOMRect, svgIci: boolean): Dugum | null {
    if (el.matches(ATLA)) return null;
    const c = getComputedStyle(el);
    if (c.display === 'none') return null;
    const r = svgIci ? null : el.getBoundingClientRect();
    const yer = c.position !== 'static';
    const d: Dugum = {
      el,
      svg: svgIci,
      k: r ? { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height } : { x: 0, y: 0, w: 0, h: 0 },
      matris: null,
      ox: 0,
      oy: 0,
      opak: 1,
      gorunur: true,
      dashOfs: 0,
      zemin: null,
      seritler: null,
      yaricap: 0,
      kenar: null,
      golge: null,
      kirp: false,
      z: yer ? (c.zIndex === 'auto' ? 0 : Number(c.zIndex)) : -1,
      dolgu: null,
      dolguOpak: 1,
      cizgi: null,
      cizgiOpak: 1,
      cizgiKalin: 0,
      cizgiUc: 'butt',
      yol: null,
      cevre: 0,
      metinler: [],
      cocuklar: [],
    };
    this.harita.set(el, d);
    if (svgIci) this.svgStil(d, c);
    else this.kutuStil(d, c, s);
    const svgKoku = el.localName === 'svg';
    if (svgKoku || svgIci || !(el instanceof HTMLImageElement)) {
      for (const ck of el.children) {
        const cd = this.dugum(ck, s, svgKoku || svgIci);
        if (cd) d.cocuklar.push(cd);
      }
    }
    // konumsuzlar önce, sonra z sırası (kararlı sıralama DOM sırasını korur)
    if (!svgIci && !svgKoku) d.cocuklar.sort((a, b) => a.z - b.z);
    return d;
  }

  private kutuStil(d: Dugum, c: CSSStyleDeclaration, s: DOMRect): void {
    d.zemin = renkCoz(c.backgroundColor);
    if (c.backgroundImage !== 'none') {
      d.seritler = seritliZemin(c.backgroundImage);
      if (!d.seritler) this.uyar(`background-image ${c.backgroundImage}`);
    }
    const y = c.borderTopLeftRadius;
    d.yaricap = Math.min(y.endsWith('%') ? (say(y) / 100) * d.k.w : say(y), d.k.w / 2, d.k.h / 2);
    const kw = c.borderTopStyle === 'none' ? 0 : say(c.borderTopWidth);
    const kr = kw > 0 ? renkCoz(c.borderTopColor) : null;
    if (kr) d.kenar = { w: kw, renk: kr };
    d.golge = golgeCoz(c.boxShadow) ?? golgeCoz(c.filter);
    d.kirp = c.overflowX !== 'visible' || c.clipPath.startsWith('inset');
    if (d.el.localName === 'svg' || d.el instanceof HTMLImageElement) return;
    this.isaretci(d, c);
    for (const n of d.el.childNodes) if (n.nodeType === Node.TEXT_NODE && n.nodeValue?.trim()) this.metin(d, n as Text, c, s);
  }

  private font(c: CSSStyleDeclaration): string {
    return `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
  }

  /** Metin satırları ve harf konumları DOM'dan okunur (satır kırma, harf aralığı ve kerning yeniden hesaplanmaz). */
  private metin(d: Dugum, n: Text, c: CSSStyleDeclaration, s: DOMRect): void {
    const font = this.font(c);
    this.olcuCtx.font = font;
    const fm = this.olcuCtx.measureText('x');
    const cik = fm.fontBoundingBoxAscent / (fm.fontBoundingBoxAscent + fm.fontBoundingBoxDescent);
    const ar = document.createRange();
    let harfler: (Harf & { sag: number; ust: number })[] = [];
    let i = 0;
    for (const g of parcala(n.data)) {
      ar.setStart(n, i);
      i += g.length;
      ar.setEnd(n, i);
      if (!g.trim()) continue;
      const r = ar.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      harfler.push({ m: g, x: r.left - s.left, y: r.top - s.top + r.height * cik, sag: r.right - s.left, ust: r.top - s.top });
    }
    const satirSiniri = Number(c.getPropertyValue('-webkit-line-clamp')) || 0;
    // gerçekten gizlenen satır varsa kesilir (scrollHeight, sıkı satır aralığında harf kuyrukları yüzünden de büyür)
    const gorunen = satirSiniri > 0 ? harfler.filter((h) => h.ust < d.k.y + d.k.h - 4) : harfler;
    if (gorunen.length < harfler.length) {
      harfler = gorunen;
      const sonY = harfler.at(-1)?.y ?? 0;
      const en = this.olcuCtx.measureText('…').width;
      while (harfler.length > 0 && harfler.at(-1)!.y === sonY && harfler.at(-1)!.sag + en > d.k.x + d.k.w) harfler.pop();
      const son = harfler.at(-1);
      if (son) harfler.push({ m: '…', x: son.sag, y: son.y, sag: son.sag + en, ust: son.ust });
    }
    d.metinler.push({ harfler, font, renk: renkCoz(c.color) ?? '#000', golge: golgeCoz(c.textShadow) });
  }

  /** Sıralı liste numarası (::marker DOM'da yoktur). */
  private isaretci(d: Dugum, c: CSSStyleDeclaration): void {
    if (c.display !== 'list-item' || c.listStyleType !== 'decimal' || !d.el.parentElement) return;
    const no = [...d.el.parentElement.children].indexOf(d.el) + 1;
    const font = this.font(c);
    this.olcuCtx.font = font;
    const m = this.olcuCtx.measureText(`${no}. `);
    const sy = say(c.lineHeight);
    const yuk = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent;
    d.metinler.push({ harfler: [{ m: `${no}.`, x: d.k.x - m.width, y: d.k.y + (sy - yuk) / 2 + m.fontBoundingBoxAscent }], font, renk: renkCoz(c.color) ?? '#000', golge: null });
  }

  private svgStil(d: Dugum, c: CSSStyleDeclaration): void {
    const el = d.el as SVGGraphicsElement;
    const o = (ad: string): number => say(el.getAttribute(ad));
    d.dolgu = renkCoz(c.fill);
    d.dolguOpak = say(c.fillOpacity);
    d.cizgi = renkCoz(c.stroke);
    d.cizgiOpak = say(c.strokeOpacity);
    d.cizgiKalin = say(c.strokeWidth);
    d.cizgiUc = c.strokeLinecap as CanvasLineCap;
    if (el.localName === 'rect') {
      d.k = { x: o('x'), y: o('y'), w: o('width'), h: o('height') };
      d.yol = new Path2D();
      dikdortgen(d.yol, d.k, Math.min(o('rx'), d.k.w / 2, d.k.h / 2));
    } else if (el.localName === 'circle') {
      const r = o('r');
      d.k = { x: o('cx') - r, y: o('cy') - r, w: 2 * r, h: 2 * r };
      d.yol = new Path2D();
      d.yol.arc(o('cx'), o('cy'), r, 0, Math.PI * 2);
      const pl = o('pathLength');
      d.cevre = c.strokeDasharray !== 'none' && pl > 0 ? (2 * Math.PI * r) / pl : 0;
    } else if (el.localName === 'path') {
      d.yol = new Path2D(el.getAttribute('d') ?? '');
    } else if (el.localName === 'text') {
      const font = this.font(c);
      this.olcuCtx.font = font;
      const m = el.textContent ?? '';
      const w = this.olcuCtx.measureText(m).width;
      const x = o('x') - (c.textAnchor === 'middle' ? w / 2 : c.textAnchor === 'end' ? w : 0);
      d.metinler.push({ harfler: [{ m, x, y: o('y') }], font, renk: d.dolgu ?? '#000', golge: null });
    } else if (el.localName !== 'g') this.uyar(`svg <${el.localName}>`);
  }

  /** Hareketle değişebilen değerler (transform açıkken okunur). */
  private canli(d: Dugum): void {
    const c = getComputedStyle(d.el);
    d.opak = Number(c.opacity);
    d.gorunur = c.visibility === 'visible';
    let m = c.transform === 'none' ? null : new DOMMatrix(c.transform);
    if (d.svg) {
      if (d.cevre > 0) d.dashOfs = say(c.strokeDashoffset);
      // transform özniteliği (rotate(-90 50 50)) kullanıcı biriminde, orijinsiz
      const oz = (d.el as SVGGraphicsElement).transform?.baseVal;
      if (oz && oz.numberOfItems > 0) {
        m = DOMMatrix.fromMatrix(oz.consolidate()!.matrix);
        d.ox = d.oy = 0;
        d.matris = m;
        return;
      }
    }
    d.matris = m && !m.isIdentity ? m : null;
    if (d.matris) {
      const [x, y] = c.transformOrigin.split(' ').map(say);
      d.ox = d.svg && c.transformBox !== 'fill-box' ? x : d.k.x + x;
      d.oy = d.svg && c.transformBox !== 'fill-box' ? y : d.k.y + y;
    }
  }

  // ---------- çizim ----------
  /** Sahnenin o anki hâlini çizer. Değişen bir şey yoksa çizmez ve false döner. */
  ciz(zorla = false): boolean {
    const simdiki = new Set<Element>();
    for (const a of this.hedef.getAnimations({ subtree: true })) {
      const el = (a.effect as KeyframeEffect | null)?.target;
      if (el) simdiki.add(el);
    }
    if (this.degisti()) this.olc();
    else {
      const oku = new Set([...simdiki, ...this.hareketli]);
      if (oku.size === 0 && !zorla) return false;
      for (const el of oku) {
        const d = this.harita.get(el);
        if (d) this.canli(d);
        // visibility miras alınır
        if (d && el.children.length > 0) this.gorunurluk(d);
      }
    }
    this.hareketli = simdiki;
    const { ctx } = this;
    ctx.setTransform(this.olcek, 0, 0, this.olcek, 0, 0);
    ctx.globalAlpha = 1;
    if (this.kok) this.boya(ctx, this.kok, 0);
    return true;
  }

  private gorunurluk(d: Dugum): void {
    const g = getComputedStyle(d.el).visibility === 'visible';
    if (d.cocuklar.every((c) => c.gorunur === g)) return;
    for (const c of d.cocuklar) {
      c.gorunur = getComputedStyle(c.el).visibility === 'visible';
      this.gorunurluk(c);
    }
  }

  private boya(ctx: Ctx, d: Dugum, derinlik: number): void {
    if (d.opak <= 0.001) return;
    const alan = this.sahne.clientWidth * this.sahne.clientHeight;
    // üst üste binen içerikli büyük katman (av örtüsü, projektör) solarken grup olarak karışmalı
    if (d.opak < 0.999 && !d.svg && d.cocuklar.length > 0 && d.k.w * d.k.h > alan * 0.5) {
      const c = (this.yedek[derinlik] ??= document.createElement('canvas'));
      if (c.width !== ctx.canvas.width) {
        c.width = ctx.canvas.width;
        c.height = ctx.canvas.height;
      }
      const g = c.getContext('2d')!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      g.setTransform(ctx.getTransform());
      const op = d.opak;
      d.opak = 1;
      this.boya(g, d, derinlik + 1);
      d.opak = op;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha *= op;
      ctx.drawImage(c, 0, 0);
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.globalAlpha *= d.opak;
    if (d.matris) {
      ctx.translate(d.ox, d.oy);
      ctx.transform(d.matris.a, d.matris.b, d.matris.c, d.matris.d, d.matris.e, d.matris.f);
      ctx.translate(-d.ox, -d.oy);
    }
    if (d.gorunur) {
      if (d.svg) this.boyaSvg(ctx, d);
      else this.boyaKutu(ctx, d);
    }
    if (d.kirp) {
      const p = new Path2D();
      dikdortgen(p, d.k, d.yaricap);
      ctx.clip(p);
    }
    if (d.gorunur) for (const m of d.metinler) this.boyaMetin(ctx, m, d.dolguOpak);
    if (d.el.localName === 'svg') {
      const vb = (d.el as SVGSVGElement).viewBox.baseVal;
      const { olcek, x, y } = sigdirKutu({ x: vb.x, y: vb.y, w: vb.width, h: vb.height }, d.k);
      ctx.translate(x, y);
      ctx.scale(olcek, olcek);
    }
    for (const c of d.cocuklar) this.boya(ctx, c, derinlik);
    ctx.restore();
  }

  private golgele(ctx: Ctx, g: Golge): void {
    // canvas gölgesi transformdan etkilenmez: cihaz pikseli verilir
    const t = ctx.getTransform();
    const o = Math.hypot(t.a, t.b);
    ctx.shadowColor = g.renk;
    ctx.shadowOffsetX = g.x * o;
    ctx.shadowOffsetY = g.y * o;
    ctx.shadowBlur = g.bulanik * o;
  }

  private boyaKutu(ctx: Ctx, d: Dugum): void {
    const { k } = d;
    if (k.w <= 0 || k.h <= 0) return;
    if (d.golge && d.golge.yayilma > 100) {
      // spot: kutunun dışını kaplayan dev yayılma
      const u = d.golge.yayilma;
      const p = new Path2D();
      p.rect(k.x - u, k.y - u, k.w + 2 * u, k.h + 2 * u);
      dikdortgen(p, k, d.yaricap);
      ctx.fillStyle = d.golge.renk;
      ctx.fill(p, 'evenodd');
    } else if (d.golge) {
      ctx.save();
      this.golgele(ctx, d.golge);
      ctx.fillStyle = '#000';
      const p = new Path2D();
      dikdortgen(p, k, d.yaricap);
      ctx.fill(p);
      ctx.restore();
    }
    if (d.zemin) {
      ctx.fillStyle = d.zemin;
      if (d.yaricap > 0) {
        const p = new Path2D();
        dikdortgen(p, k, d.yaricap);
        ctx.fill(p);
      } else ctx.fillRect(k.x, k.y, k.w, k.h);
    }
    if (d.seritler && d.seritler.length > 0) {
      const adim = d.seritler.at(-1)!.son;
      for (let x = 0; x < k.w; x += adim) {
        for (const s of d.seritler) {
          const en = Math.min(k.w, x + s.son) - (x + s.bas);
          if (en <= 0) continue;
          ctx.fillStyle = s.renk;
          ctx.fillRect(k.x + x + s.bas, k.y, en, k.h);
        }
      }
    }
    if (d.el instanceof HTMLImageElement) this.boyaResim(ctx, d, d.el);
    if (d.kenar) {
      const y = d.kenar.w / 2;
      const p = new Path2D();
      dikdortgen(p, { x: k.x + y, y: k.y + y, w: k.w - d.kenar.w, h: k.h - d.kenar.w }, Math.max(0, d.yaricap - y));
      ctx.strokeStyle = d.kenar.renk;
      ctx.lineWidth = d.kenar.w;
      ctx.stroke(p);
    }
  }

  private boyaResim(ctx: Ctx, d: Dugum, img: HTMLImageElement): void {
    if (!img.complete || img.naturalWidth === 0) return;
    const { k } = d;
    ctx.save();
    if (d.yaricap > 0) {
      const p = new Path2D();
      dikdortgen(p, k, d.yaricap);
      ctx.clip(p);
    }
    ctx.imageSmoothingQuality = 'high';
    if (img.src.endsWith('.svg')) ctx.drawImage(img, k.x, k.y, k.w, k.h);
    else {
      const s = kaplaKaynak(img.naturalWidth, img.naturalHeight, k.w, k.h);
      ctx.drawImage(img, s.x, s.y, s.w, s.h, k.x, k.y, k.w, k.h);
    }
    ctx.restore();
  }

  private boyaSvg(ctx: Ctx, d: Dugum): void {
    if (!d.yol) return;
    const a = ctx.globalAlpha;
    if (d.dolgu && d.dolguOpak > 0) {
      ctx.globalAlpha = a * d.dolguOpak;
      ctx.fillStyle = d.dolgu;
      ctx.fill(d.yol);
    }
    if (d.cizgi && d.cizgiKalin > 0) {
      const oran = d.cevre > 0 ? 1 - d.dashOfs / 100 : 1;
      if (oran > 0.0005) {
        ctx.globalAlpha = a * d.cizgiOpak;
        ctx.strokeStyle = d.cizgi;
        ctx.lineWidth = d.cizgiKalin;
        ctx.lineCap = d.cizgiUc;
        if (d.cevre > 0) {
          ctx.setLineDash([100 * d.cevre, 100 * d.cevre]);
          ctx.lineDashOffset = d.dashOfs * d.cevre;
        }
        ctx.stroke(d.yol);
        ctx.setLineDash([]);
      }
    }
    ctx.globalAlpha = a;
  }

  private boyaMetin(ctx: Ctx, m: Metin, opak: number): void {
    ctx.save();
    ctx.globalAlpha *= opak;
    ctx.font = m.font;
    ctx.fillStyle = m.renk;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (m.golge) this.golgele(ctx, m.golge);
    for (const h of m.harfler) ctx.fillText(h.m, h.x, h.y);
    ctx.restore();
  }
}

function dikdortgen(p: Path2D, k: Dik, r: number): void {
  if (r <= 0) p.rect(k.x, k.y, k.w, k.h);
  else p.roundRect(k.x, k.y, k.w, k.h, r);
}
