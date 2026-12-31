// Hareket altyapısı. Her slaytın DOM'u DOĞAL (= son) hâlindedir; animasyon, o hâle doğru oynayan Web Animations
// API (transform/opacity) ya da rAF ile yazılır. Böylece "son hâle atla" = animasyonu bitir, "iptal" = doğal hâle dön,
// reduced-motion = hiç animasyon başlatma. style özniteliği yazılmaz (CSP): yalnızca WAAPI ve CSSOM.

// "Hızlı başla, yumuşak dur"; EASE_YAY hafif overshoot'lu kalkış.
export const EASE_CIKIS = 'cubic-bezier(0.16, 1, 0.3, 1)';
export const EASE_YAY = 'cubic-bezier(0.34, 1.45, 0.64, 1)';
export const EASE_YUMUSAK = 'cubic-bezier(0.45, 0, 0.2, 1)';

/** Ortak giriş: öğeler sırayla, 40 ms aralıkla, 12 px aşağıdan yukarı + opacity. */
export const GIRIS_ARALIK_MS = 40;
export const GIRIS_SURE_MS = 600;
export const GIRIS_KAYMA_PX = 12;

// ---------- saf yardımcılar (testli) ----------
/** Seed'li, tekrarlanabilir rastgele sayı üreteci (mulberry32). */
export function tohumluRastgele(tohum: number): () => number {
  let a = tohum >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Dizi içinden seed'li, tekrarlanabilir bir permütasyon (Fisher–Yates). */
export function tohumluKaristir<T>(dizi: readonly T[], tohum: number): T[] {
  const r = tohumluRastgele(tohum);
  const k = [...dizi];
  for (let i = k.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [k[i], k[j]] = [k[j], k[i]];
  }
  return k;
}

/** Üstel yavaşlayan ilerleme: başta hızlı, sonda yumuşak (easeOutQuart). t: 0–1. */
export function yavaslayan(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 4;
}

/** Sayacın t anındaki tam sayı değeri. */
export function sayacDegeri(t: number, hedef: number): number {
  return Math.round(hedef * yavaslayan(t));
}

/** Odometer için hane listesi: 164 -> [1, 6, 4]. Negatif/ondalık yok sayılır. */
export function haneler(n: number): number[] {
  return String(Math.max(0, Math.trunc(n)))
    .split('')
    .map(Number);
}

/** Her gün 24 saatlik dairelerin doluluk oranları: 164 saat -> 6 tam + 0,833. Son daire kısmi. */
export function gunDaireleri(saat: number, enCok = 7): { oranlar: number[]; kalanGun: number } {
  const tam = Math.floor(saat / 24);
  const kalan = saat / 24 - tam;
  const gorunen = Math.min(enCok, kalan > 0 ? tam + 1 : tam);
  const oranlar: number[] = [];
  for (let i = 0; i < gorunen; i++) oranlar.push(i < tam ? 1 : kalan);
  return { oranlar, kalanGun: Math.max(0, (kalan > 0 ? tam + 1 : tam) - gorunen) };
}

/** 35 mm film: 24 kare/sn = 90 ft/dk = 27,432 m/dk. Dakika -> kilometre. */
export const FILM_METRE_DAKIKA = 27.432;
export function filmKm(dakika: number): number {
  return (dakika * FILM_METRE_DAKIKA) / 1000;
}

/** i. öğenin giriş gecikmesi (ms): üst sınırlı, böylece uzun listeler gecikmez. */
export function giris(i: number, aralik = GIRIS_ARALIK_MS, enCok = 600): number {
  return Math.min(i * aralik, enCok);
}

/** Günün sırası 0–365 -> ay/gün için yıl günleri sayacı: n. günün tarihi 'YYYY-MM-DD'. */
export function yilGunu(yil: number, n: number): string {
  return new Date(Date.UTC(yil, 0, 1 + n)).toISOString().slice(0, 10);
}

// ---------- ortam: reduced-motion, düşük donanım, sekme görünürlüğü ----------
class Ortam {
  azHareket = false;
  sade = false;
  private olculdu = false;
  private oynaticilar = new Set<Oynatici>();

  constructor() {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.azHareket = mq.matches;
    mq.addEventListener('change', () => {
      this.azHareket = mq.matches;
    });
    this.sade = (navigator.hardwareConcurrency ?? 8) <= 4;
    document.addEventListener('visibilitychange', () => {
      for (const o of this.oynaticilar) document.hidden ? o.duraklat() : o.surdur();
    });
  }

  kaydet(o: Oynatici): void {
    this.oynaticilar.add(o);
  }

  birak(o: Oynatici): void {
    this.oynaticilar.delete(o);
  }

  /** İlk animasyonlu sahnede ~12 karenin süresini ölçer; ortalama > 32 ms ise ağır sahneler sadeleşir. */
  olc(): void {
    if (this.olculdu || this.sade || typeof requestAnimationFrame === 'undefined') return;
    this.olculdu = true;
    const sureler: number[] = [];
    let son = performance.now();
    const kare = (): void => {
      const simdi = performance.now();
      sureler.push(simdi - son);
      son = simdi;
      if (sureler.length < 14) requestAnimationFrame(kare);
      else {
        const olculen = sureler.slice(2); // ilk kareler JIT/yerleşim gürültüsü
        if (olculen.reduce((a, b) => a + b, 0) / olculen.length > 32) this.sade = true;
      }
    };
    requestAnimationFrame(kare);
  }
}

export const ortam = new Ortam();

type RafIs = { iptal: () => void };

/** Bir slaytın animasyon yaşam döngüsü: oynat → (bitir | iptal). Aynı slayt yeniden oynatılabilir. */
export class Oynatici {
  protected anims = new Set<Animation>();
  protected rafIsleri = new Set<RafIs>();
  protected sonlar: (() => void)[] = [];
  protected bittiMi = false;
  protected betikSuruyor = false;
  protected nesil = 0;
  protected bekleyenler = new Set<{ coz: (b: boolean) => void }>();

  /** `kayitli` false: ekran ortamına bağlanmaz (sekme gizlenince duraklamaz); dışa aktarımın sanal saati kullanır. */
  constructor(kayitli = true) {
    if (kayitli) ortam.kaydet(this);
  }

  /**
   * Gerçek dış iş (ör. görsel çözme): ekranda yalnızca beklenir. Sanal saat (disa-saat.ts) iş sürerken durur; betikler
   * hareket dışı beklemelerini bununla sarmalıdır, yoksa dışa aktarılan videoda boş kareler oluşur.
   */
  disIs<T>(is: Promise<T>): Promise<T> {
    return is;
  }

  get azHareket(): boolean {
    return ortam.azHareket;
  }

  get sade(): boolean {
    return ortam.sade;
  }

  /** bitir() çağrıldı mı: betikler her bekleme sonrası bunu denetler (ya da await sonucuna bakar). */
  get bitti(): boolean {
    return this.bittiMi;
  }

  /** Bu çalıştırmanın sonunda (bitir ya da iptal) DOM'u doğal/son hâle getiren geri çağrı. */
  son(fn: () => void): void {
    this.sonlar.push(fn);
  }

  /** Slayt aktif olunca. Reduced-motion'da hiçbir şey başlatılmaz; DOM zaten son hâldedir. */
  baslat(fn: (o: Oynatici) => void | Promise<void>): void {
    this.iptal();
    this.bittiMi = false;
    if (this.azHareket) return;
    ortam.olc();
    const g = ++this.nesil;
    this.betikSuruyor = true;
    Promise.resolve(fn(this))
      .catch(() => undefined)
      .finally(() => {
        if (g === this.nesil) this.betikSuruyor = false;
      });
  }

  /** Betik (bekleme araları dahil) ya da herhangi bir animasyon sürüyor mu. */
  calisiyor(): boolean {
    return !this.bittiMi && (this.betikSuruyor || this.anims.size > 0 || this.rafIsleri.size > 0);
  }

  /** WAAPI: doğal (son) hâle doğru oynar; bitince true, iptal/atlamada false. */
  async oyna(el: Element | null | undefined, kare: Keyframe[] | PropertyIndexedKeyframes, secenek: KeyframeAnimationOptions = {}): Promise<boolean> {
    if (!el || this.bittiMi || this.azHareket) return false;
    const a = el.animate(kare, { fill: 'backwards', easing: EASE_CIKIS, ...secenek });
    this.anims.add(a);
    try {
      await a.finished;
      return !this.bittiMi;
    } catch {
      return false; // cancel
    } finally {
      this.anims.delete(a);
    }
  }

  /** Aynı anda başlatır (fire-and-forget); Promise döner ama beklemek gerekmez. */
  basla(el: Element | null | undefined, kare: Keyframe[] | PropertyIndexedKeyframes, secenek: KeyframeAnimationOptions = {}): Promise<boolean> {
    return this.oyna(el, kare, secenek);
  }

  /** Ortak giriş: öğeler sırayla 40 ms aralıkla 12 px aşağıdan yukarı + opacity. */
  girisSirali(ogeler: Iterable<Element | null | undefined>, baslangicGecikme = 0): void {
    let i = 0;
    for (const el of ogeler) {
      if (!el) continue;
      void this.oyna(el, [{ opacity: 0, transform: `translateY(${GIRIS_KAYMA_PX}px)` }, { opacity: 1, transform: 'translateY(0)' }], {
        duration: GIRIS_SURE_MS,
        delay: baslangicGecikme + giris(i++),
      });
    }
  }

  /** Duraklatılabilir bekleme (sekme gizliyken süre işlemez). bitir/iptal'de false. */
  bekle(ms: number): Promise<boolean> {
    if (this.bittiMi || this.azHareket) return Promise.resolve(false);
    return new Promise((coz) => {
      let gecen = 0;
      let son = performance.now();
      let id = 0;
      const kayit = { coz };
      const is: RafIs = {
        iptal: () => {
          cancelAnimationFrame(id);
          this.rafIsleri.delete(is);
          this.bekleyenler.delete(kayit);
          coz(false);
        },
      };
      const kare = (simdi: number): void => {
        gecen += Math.min(simdi - son, 50);
        son = simdi;
        if (gecen >= ms) {
          this.rafIsleri.delete(is);
          this.bekleyenler.delete(kayit);
          coz(!this.bittiMi);
        } else id = requestAnimationFrame(kare);
      };
      this.rafIsleri.add(is);
      this.bekleyenler.add(kayit);
      id = requestAnimationFrame(kare);
    });
  }

  /**
   * rAF ile 0–1 ilerleme geri çağrısı (sayaçlar, tarih sayacı). `ease` ilerlemeyi dönüştürür.
   * Sekme gizliyken süre işlemez (kare başına en çok 50 ms). Bitişte cb(1) çağrılır; iptalde çağrılmaz.
   */
  ilerleme(sureMs: number, cb: (t: number) => void, ease: (t: number) => number = (t) => t): Promise<boolean> {
    if (this.bittiMi || this.azHareket) return Promise.resolve(false);
    return new Promise((coz) => {
      let gecen = 0;
      let son = performance.now();
      let id = 0;
      const is: RafIs = {
        iptal: () => {
          cancelAnimationFrame(id);
          this.rafIsleri.delete(is);
          coz(false);
        },
      };
      const kare = (simdi: number): void => {
        gecen += Math.min(simdi - son, 50);
        son = simdi;
        const t = Math.min(1, gecen / sureMs);
        cb(ease(t));
        if (t >= 1) {
          this.rafIsleri.delete(is);
          coz(!this.bittiMi);
        } else id = requestAnimationFrame(kare);
      };
      this.rafIsleri.add(is);
      id = requestAnimationFrame(kare);
    });
  }

  /** Sayaç: el.textContent 0'dan hedefe. Son değer (bicim ile) bitişte yazılır; ekran okuyucu etiketi çağıranda. */
  sayac(el: Element, hedef: number, sureMs: number, bicim: (n: number) => string = String): Promise<boolean> {
    this.son(() => {
      el.textContent = bicim(hedef);
    });
    return this.ilerleme(sureMs, (t) => {
      el.textContent = bicim(sayacDegeri(t, hedef));
    });
  }

  /** Son hâle atla: tüm animasyonlar biter, rAF işleri iptal olur, son() geri çağrıları çalışır. */
  bitir(): void {
    if (this.bittiMi) return;
    this.bittiMi = true;
    this.betikSuruyor = false;
    for (const a of [...this.anims]) {
      try {
        a.finish();
      } catch {
        a.cancel();
      }
    }
    this.anims.clear();
    for (const i of [...this.rafIsleri]) i.iptal();
    this.rafIsleri.clear();
    this.sonlariCalistir();
  }

  /** Slayttan çıkış: her şey durur, DOM doğal hâle döner (yeniden girişte baştan oynar). */
  iptal(): void {
    for (const a of [...this.anims]) a.cancel();
    this.anims.clear();
    for (const i of [...this.rafIsleri]) i.iptal();
    this.rafIsleri.clear();
    this.nesil++; // eski betiğin kalıntıları yeni çalıştırmayı etkilemesin
    this.betikSuruyor = false;
    this.sonlariCalistir();
    this.bittiMi = false;
  }

  protected sonlariCalistir(): void {
    const l = this.sonlar;
    this.sonlar = [];
    for (const fn of l) fn();
  }

  duraklat(): void {
    for (const a of this.anims) if (a.playState === 'running') a.pause();
  }

  surdur(): void {
    for (const a of this.anims) if (a.playState === 'paused') a.play();
  }

  yokEt(): void {
    this.iptal();
    ortam.birak(this);
  }
}
