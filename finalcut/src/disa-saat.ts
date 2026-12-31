// Dışa aktarımın sanal saati. Slayt betikleri (oynat / dokun) ekrandakiyle AYNIDIR; yalnızca zaman elle ilerler:
// WAAPI animasyonları oluşturulur oluşturulmaz durdurulur ve currentTime her karede yazılır, beklemeler ve sayaçlar da
// aynı saati okur. performance.now / rAF yoktur: sonuç cihaz hızından bağımsızdır, sekme gizliyken de sürer.
import { EASE_CIKIS, Oynatici } from './hareket.ts';

/** Bir makro görev: bekleyen tüm Promise zincirleri çalışır. setTimeout'un aksine arka planda kısılmaz. */
export function nefes(): Promise<void> {
  return new Promise((coz) => {
    const k = new MessageChannel();
    k.port1.onmessage = () => {
      k.port1.close();
      coz();
    };
    k.port2.postMessage(0);
  });
}

type Is = { bas: number; sure: number; kare: (gecen: number) => void; bitti: () => void; coz: (b: boolean) => void; iptal: () => void };

const bos = (): void => undefined;

export class SanalOynatici extends Oynatici {
  simdi = 0;
  private isler = new Set<Is>();
  private disSayisi = 0;
  private disBekleyen: (() => void)[] = [];

  constructor() {
    super(false);
  }

  // Çıktı bir dosyadır: az hareket ve düşük donanım ayarları ekran içindir, videoyu etkilemez.
  override get azHareket(): boolean {
    return false;
  }

  override get sade(): boolean {
    return false;
  }

  override baslat(fn: (o: Oynatici) => void | Promise<void>): void {
    this.iptal();
    const g = ++this.nesil;
    this.betikSuruyor = true;
    Promise.resolve(fn(this))
      .catch(bos)
      .finally(() => {
        if (g === this.nesil) this.betikSuruyor = false;
      });
  }

  override calisiyor(): boolean {
    return !this.bittiMi && (this.betikSuruyor || this.isler.size > 0);
  }

  private ekle(sure: number, kare: (gecen: number) => void, bitti: () => void, iptal: () => void): Promise<boolean> {
    return new Promise((coz) => {
      this.isler.add({ bas: this.simdi, sure, kare, bitti, coz, iptal });
    });
  }

  override oyna(el: Element | null | undefined, kare: Keyframe[] | PropertyIndexedKeyframes, secenek: KeyframeAnimationOptions = {}): Promise<boolean> {
    if (!el || this.bittiMi) return Promise.resolve(false);
    const a = el.animate(kare, { fill: 'backwards', easing: EASE_CIKIS, ...secenek });
    a.finished.catch(bos);
    a.pause();
    a.currentTime = 0;
    const sure = Number(a.effect?.getComputedTiming().endTime ?? 0);
    return this.ekle(
      sure,
      (gecen) => {
        a.currentTime = gecen;
      },
      () => a.finish(),
      () => a.cancel(),
    );
  }

  override bekle(ms: number): Promise<boolean> {
    if (this.bittiMi) return Promise.resolve(false);
    return this.ekle(ms, bos, bos, bos);
  }

  override ilerleme(sureMs: number, cb: (t: number) => void, ease: (t: number) => number = (t) => t): Promise<boolean> {
    if (this.bittiMi) return Promise.resolve(false);
    return this.ekle(sureMs, (gecen) => cb(ease(gecen / sureMs)), () => cb(ease(1)), bos);
  }

  override async disIs<T>(is: Promise<T>): Promise<T> {
    this.disSayisi++;
    try {
      return await is;
    } finally {
      this.disSayisi--;
      if (this.disSayisi === 0) for (const f of this.disBekleyen.splice(0)) f();
    }
  }

  /** Betikler bir sonraki zaman beklemesine varana dek bekler (gerçek dış işler dahil; bu sırada saat durur). */
  async durul(): Promise<void> {
    await nefes();
    while (this.disSayisi > 0) {
      await new Promise<void>((coz) => this.disBekleyen.push(coz));
      await nefes();
    }
  }

  /** Saati ilerletir; süresi dolan işleri bitirir ve betiklerin devam etmesini bekler. */
  async ilerlet(ms: number): Promise<void> {
    this.simdi += ms;
    for (const is of [...this.isler]) {
      const gecen = this.simdi - is.bas;
      // kayan nokta artığı (30 fps adımı) bir kare gecikme yaratmasın
      if (gecen >= is.sure - 0.01) {
        this.isler.delete(is);
        is.bitti();
        is.coz(!this.bittiMi);
      } else is.kare(gecen);
    }
    await this.durul();
  }

  override bitir(): void {
    if (this.bittiMi) return;
    this.bittiMi = true;
    this.betikSuruyor = false;
    for (const is of [...this.isler]) {
      is.bitti();
      is.coz(false);
    }
    this.isler.clear();
    this.sonlariCalistir();
  }

  override iptal(): void {
    for (const is of [...this.isler]) {
      is.iptal();
      is.coz(false);
    }
    this.isler.clear();
    this.nesil++;
    this.betikSuruyor = false;
    this.sonlariCalistir();
    this.bittiMi = false;
  }

  override yokEt(): void {
    this.iptal();
  }
}
