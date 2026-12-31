// Üretilen dosyayı kullanıcıya verme yolları: paylaşım sayfası ya da Blob URL + a[download].
import { h } from './dom.ts';
import { t } from './metinler.ts';

export type KayitSonucu = 'paylasildi' | 'indirildi' | 'vazgecildi';

export function indir(blob: Blob, ad: string): void {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: ad });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** iPhone/iPad'de indirilen dosya Fotoğraflar'a gitmez; "Görüntüyü/Videoyu Kaydet" yalnızca paylaşım sayfasındadır. */
export function paylasimlaKaydet(): boolean {
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

export function paylasabilir(dosyalar: File[]): boolean {
  return typeof navigator.canShare === 'function' && navigator.canShare({ files: dosyalar });
}

/** Dokunuşla aynı görevde çağrılmalı (navigator.share kullanıcı etkinliği ister). */
export async function paylas(dosyalar: File[]): Promise<KayitSonucu> {
  try {
    await navigator.share({ files: dosyalar, title: t('marka') });
    return 'paylasildi';
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'vazgecildi'; // kullanıcı kapattı: hata değil
    throw e;
  }
}

/** Tek dosya: iOS'ta paylaşım sayfası, diğerlerinde doğrudan indirme. */
export async function dosyaKaydet(blob: Blob, ad: string): Promise<KayitSonucu> {
  if (paylasimlaKaydet()) {
    const d = new File([blob], ad, { type: blob.type });
    if (paylasabilir([d])) return paylas([d]);
  }
  indir(blob, ad);
  return 'indirildi';
}
