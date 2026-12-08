// Dil değiştirme bağlantısı: gerçek <a href> (hreflang + lang); yol önekini değiştirir, sorgu (slayt `?s=`) korunur.
// Otomatik yönlendirme yok. `history.replaceState` yeniden çizim tetiklemez; story slayt değişince
// `dilBaglantilariniGuncelle()` çağrılır.
import { digerDilYolu } from '../worker/rota.ts';
import { DIL, t } from './metinler.ts';

const baglantilar = new Set<HTMLAnchorElement>();

function hedef(): string {
  return digerDilYolu(location.pathname, DIL) + location.search;
}

export function dilBaglantilariniGuncelle(): void {
  for (const a of baglantilar) {
    if (!a.isConnected) {
      baglantilar.delete(a);
      continue;
    }
    a.href = hedef();
  }
}

export function dilBagi(): HTMLAnchorElement {
  const a = document.createElement('a');
  a.className = 'dil-bagi';
  a.hreflang = t('dil_gec_lang');
  a.lang = t('dil_gec_lang');
  a.setAttribute('aria-label', t('dil_gec_etiket'));
  a.title = t('dil_gec_etiket');
  a.textContent = t('dil_gec_kod');
  a.href = hedef();
  baglantilar.add(a);
  return a;
}
