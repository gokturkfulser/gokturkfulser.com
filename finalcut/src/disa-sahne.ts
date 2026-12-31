// Dışa aktarım sahnesi: ekrandakinden AYRI bir slayt kümesi, ekran dışında 486x864 CSS pikselinde (ekrandaki 9:16 kartın
// aynı kuralları) kurulur ve cizici.ts ile 1080x1920 canvas'a çizilir. PNG'ler ve video aynı sahneyi kullanır.
import { API, type Stats } from './api.ts';
import { Cizici } from './cizici.ts';
import { nefes, SanalOynatici } from './disa-saat.ts';
import { h } from './dom.ts';
import { Oynatici } from './hareket.ts';
import { KART_H, KART_W } from './kart-duzen.ts';
import { yazilariYukle } from './kartlar.ts';
import { t } from './metinler.ts';
import { slaytlariUret, type Slayt } from './slaytlar.ts';

export const SAHNE_W = 486;
const SAHNE_H = 864;
/** İçerik bu aralıkta kalır: üstte imza, altta kenar payı. */
const UST_SINIR = 66;
const ALT_SINIR = 846;
const RESIM_BEKLE_MS = 8000;

/** Az hareketli oynatıcı: ödüllerin dokun() mantığı sahneyi animasyonsuz değiştirir (PNG'ler için). */
class DurgunOynatici extends Oynatici {
  constructor() {
    super(false);
  }

  override get azHareket(): boolean {
    return true;
  }
}

/** Tüm işlerin ortak iptali: kullanıcı iptal etti ya da panel kapandı. */
export class Iptal extends Error {}
export function iptalse(s: AbortSignal): void {
  if (s.aborted) throw new Iptal();
}

function yukle(url: string): Promise<boolean> {
  return new Promise((coz) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => coz(true);
    img.onerror = () => coz(false);
    img.src = url;
  });
}

const surely = (p: Promise<unknown>, ms: number): Promise<unknown> => Promise.race([p, new Promise((coz) => setTimeout(coz, ms))]);

/**
 * Canvas, değişken yazı tipinin optik boyut eksenini DOM gibi uyguluyor mu (Safari'de sürüme göre değişebilir). Uygulamıyorsa
 * harfler ölçülen yerlerinden taşar: sahne, eksensiz (yalnız wght) dosyaya geçer ve ikisi yine aynı olur.
 */
function canvasYazisiAyni(kart: HTMLElement): boolean {
  const ornek = h('span', { class: 'disa-ornek' }, '0146 Final Cut');
  kart.append(ornek);
  const c = getComputedStyle(ornek);
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
  const dom = ornek.getBoundingClientRect().width;
  const fark = Math.abs(ctx.measureText(ornek.textContent!).width - dom) / dom;
  ornek.remove();
  return fark < 0.01;
}

export class DisaSahne {
  readonly canvas: HTMLCanvasElement;
  readonly slaytlar: Slayt[];
  private kart: HTMLElement;
  private yer: HTMLElement;
  private cizici: Cizici | null = null;
  private ctx: CanvasRenderingContext2D;
  private yuksek = new Map<string, Promise<boolean>>();
  private bakilan = new WeakSet<HTMLImageElement>();

  constructor(st: Stats, yol: string) {
    this.slaytlar = slaytlariUret(st, yol, true);
    for (const s of this.slaytlar) {
      s.el.append(
        h(
          'div',
          { class: 'disa-imza' },
          h('p', { class: 'disa-marka' }, t('marka')),
          h('div', { class: 'disa-sag' }, h('p', null, t('kart_alan')), h('p', null, t('disa_tmdb'))),
        ),
      );
    }
    this.yer = h('div', { class: 'slayt' });
    this.kart = h('div', { class: 'kart-9-16 disa', 'aria-hidden': 'true', inert: '' }, this.yer);
    this.canvas = document.createElement('canvas');
    this.canvas.width = KART_W;
    this.canvas.height = KART_H;
    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('canvas');
    this.ctx = ctx;
    document.body.append(this.kart);
  }

  birak(): void {
    this.cizici?.birak();
    this.cizici = null;
    this.kart.remove();
    this.canvas.width = this.canvas.height = 0; // iOS canvas belleğini hemen bıraksın
  }

  /** Slaytı sahneye koyar; yazı tipleri ve görseller hazır olana dek bekler. */
  async kur(s: Slayt): Promise<void> {
    this.cizici?.birak();
    this.kart.style.setProperty('--zemin', s.tema.zemin);
    this.kart.style.setProperty('--on', s.tema.on);
    this.kart.style.setProperty('--ikincil', s.tema.ikincil);
    this.kart.style.setProperty('--vurgu', s.tema.vurgu);
    s.sifirla?.();
    for (const img of s.el.querySelectorAll('img')) img.loading = 'eager';
    this.yer.replaceChildren(s.el);
    this.cizici = new Cizici(this.kart, s.el, this.ctx, KART_W / SAHNE_W);
    await document.fonts.ready;
    if (!canvasYazisiAyni(this.kart)) {
      await yazilariYukle();
      this.kart.classList.add('disa-duz-yazi');
    }
    await this.gorseller();
    this.sigdir(s.el);
  }

  /** İçerik imzaya ya da kenara taşıyorsa (ör. uzun adlı kişiler) sütunu bir bütün olarak küçültür. */
  private sigdir(el: HTMLElement): void {
    const ic = el.querySelector<HTMLElement>('.s-ic');
    if (!ic) return;
    ic.style.transform = '';
    const ust0 = this.kart.getBoundingClientRect().top;
    const r = [...ic.children].filter((c) => !c.matches('.sr-only')).map((c) => c.getBoundingClientRect());
    const ust = Math.min(...r.map((x) => x.top)) - ust0;
    const alt = Math.max(...r.map((x) => x.bottom)) - ust0;
    if (ust >= UST_SINIR && alt <= ALT_SINIR) return;
    const k = Math.min(1, (ALT_SINIR - UST_SINIR) / (alt - ust));
    const orta = (ust + alt) / 2;
    // sınırın içinde kalacak en yakın yer (dönüşüm orijini: sahnenin ortası)
    const yari = ((alt - ust) * k) / 2;
    const hedef = Math.min(ALT_SINIR - yari, Math.max(UST_SINIR + yari, orta));
    ic.style.transform = `translateY(${hedef - (SAHNE_H / 2 + (orta - SAHNE_H / 2) * k)}px) scale(${k})`;
  }

  /**
   * Sahnedeki görselleri bekler. Ekran için seçilen küçük posterler 1080 px'te bulanık kalır: daha büyüğü önce ayrı
   * yüklenir, ancak gerçekten geldiyse yerine konur (yoksa eldeki kalır).
   */
  async gorseller(): Promise<void> {
    const isler: Promise<unknown>[] = [];
    for (const img of this.yer.querySelectorAll('img')) {
      if (!this.bakilan.has(img)) {
        this.bakilan.add(img);
        const url = this.buyugu(img);
        if (url) {
          let p = this.yuksek.get(url);
          if (!p) this.yuksek.set(url, (p = yukle(url)));
          isler.push(
            p.then((var_) => {
              if (!var_) return undefined;
              img.src = url;
              return img.decode().catch(() => undefined);
            }),
          );
        }
      }
      if (!img.complete) isler.push(img.decode().catch(() => undefined));
    }
    if (isler.length === 0) return;
    await surely(Promise.all(isler), RESIM_BEKLE_MS);
    await nefes(); // hata işleyicileri baş harfli kutuyu koysun
    this.cizici?.kirlet();
  }

  private buyugu(img: HTMLImageElement): string | null {
    const m = /\/posters\/(\d+)\/(w92|w185)\.jpg$/.exec(img.src);
    if (!m || img.closest('.erime-p')) return null; // eriyen posterler zaten küçük
    const boyut = img.closest('.odul-afis, .fav-bir, .fav-ucan, .cik-bir') ? 'w500' : 'w185';
    return boyut === m[2] ? null : `${API}/posters/${m[1]}/${boyut}.jpg`;
  }

  /** Bir kare çizer; ekranda değişen yoksa false. */
  async kare(zorla = false): Promise<boolean> {
    if (this.cizici!.degisti()) await this.gorseller();
    return this.cizici!.ciz(zorla);
  }

  blob(): Promise<Blob> {
    return new Promise((coz, red) => this.canvas.toBlob((b) => (b ? coz(b) : red(new Error('toBlob'))), 'image/png'));
  }

  /** Slaytın durağan sayfaları: çoğunda bir tane, ödüllerde her ödül ayrı (slaytın kendi dokun() mantığıyla). */
  async sayfalar(s: Slayt, her: (sira: number) => Promise<void>): Promise<void> {
    await this.kur(s);
    const o = new DurgunOynatici();
    let i = 0;
    do {
      await this.kare(true);
      await her(i++);
    } while (s.dokun?.(o));
  }

  oynatici(): SanalOynatici {
    return new SanalOynatici();
  }
}
