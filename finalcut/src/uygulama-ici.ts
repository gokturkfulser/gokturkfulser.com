// Uygulama içi tarayıcılar (Instagram, X, TikTok...): Blob indirme çoğunda sessizce engellenir ve dosya paylaşımı yoktur;
// hata da dönmez. Bu yüzden kaydetme düğmelerinin yanında "Safari / Chrome'da aç" notu ve bağlantıyı kopyala düğmesi çıkar.
import { h } from './dom.ts';
import { t } from './metinler.ts';

/** Saf, testli. Bilinen uygulamalar + genel WebView işaretleri (Android "; wv)", iOS'ta "Safari/" geçmemesi). */
export function uygulamaIciMi(ua: string): boolean {
  if (/Instagram|FBAN|FBAV|FB_IAB|Twitter|TikTok|musical_ly|BytedanceWebview|Snapchat|LinkedInApp|Pinterest|\bLine\//i.test(ua)) return true;
  if (/Android/.test(ua)) return /; wv\)/.test(ua);
  return /iP(hone|ad|od)/.test(ua) && /AppleWebKit/.test(ua) && !/Safari\//.test(ua);
}

/** Uygulama içi tarayıcıda not + kopyala düğmesi; normal tarayıcıda null. */
export function uygulamaIciNotu(ua = navigator.userAgent): HTMLElement | null {
  if (!uygulamaIciMi(ua)) return null;
  const adres = h('input', { type: 'text', class: 'uyg-adres', readonly: '', 'aria-label': t('uyg_kopyala'), hidden: '' });
  const dugme = h('button', { type: 'button', class: 'ikincil' }, t('uyg_kopyala'));
  dugme.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      dugme.textContent = t('uyg_kopyalandi');
      window.setTimeout(() => (dugme.textContent = t('uyg_kopyala')), 2500);
    } catch {
      // pano kapalı: adres seçili metin olarak gösterilir
      adres.value = location.href;
      adres.hidden = false;
      adres.focus();
      adres.select();
    }
  });
  return h('div', { class: 'uyg-not', role: 'note' }, h('p', null, t('uyg_not')), dugme, adres);
}
