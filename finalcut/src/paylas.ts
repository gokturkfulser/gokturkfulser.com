// Kapanış slaytındaki "Paylaş" bölümü: kart seçimi, küçük önizleme, paylaş / indir.
// Kartlar Canvas 2D ile istemcide çizilir (kartlar.ts); Web Share API dosya paylaşımını destekliyorsa onunla,
// yoksa Blob URL + a[download] ile indirilir.
import type { Stats } from './api.ts';
import { h } from './dom.ts';
import { KART_H, KART_W } from './kart-duzen.ts';
import { KART_TURLERI, kartBlob, kartCiz, kartMumkun, type KartTuru } from './kartlar.ts';
import { t } from './metinler.ts';

let paylasNo = 0;
const ONIZLEME_W = 270;

const ad = (tur: KartTuru): string => t(`paylas_kart_${tur}` as const);

export function paylasBlogu(st: Stats, altEylemler?: HTMLElement): HTMLElement {
  const grup = `paylas-${++paylasNo}`;
  const turler = KART_TURLERI.filter((k) => kartMumkun(k, st));
  const onbellek = new Map<KartTuru, Promise<HTMLCanvasElement>>();
  const al = (tur: KartTuru): Promise<HTMLCanvasElement> => {
    let p = onbellek.get(tur);
    if (!p) {
      p = kartCiz(tur, st);
      p.catch(() => onbellek.delete(tur));
      onbellek.set(tur, p);
    }
    return p;
  };

  let secili: KartTuru = 'ozet';
  const durum = h('p', { class: 'paylas-durum', role: 'status' });
  const onizleme = h('canvas', { class: 'paylas-onizleme', width: ONIZLEME_W * 2, height: Math.round((ONIZLEME_W * 2 * KART_H) / KART_W), role: 'img', 'aria-label': t('paylas_onizleme_alt') });
  const dugme = h('button', { type: 'button', class: 'dugme paylas-dugme' }, t('paylas_dugme'));

  const onizlemeyiCiz = async (): Promise<void> => {
    const tur = secili;
    try {
      const c = await al(tur);
      if (tur !== secili) return;
      const ctx = onizleme.getContext('2d');
      ctx?.clearRect(0, 0, onizleme.width, onizleme.height);
      ctx?.drawImage(c, 0, 0, onizleme.width, onizleme.height);
    } catch {
      /* önizleme yoksa paylaşım yine denenir */
    }
  };

  const secenekler = turler.map((tur) => {
    const girdi = h('input', { type: 'radio', name: grup, value: tur, class: 'paylas-girdi' });
    if (tur === secili) girdi.checked = true;
    girdi.addEventListener('change', () => {
      secili = tur;
      durum.textContent = '';
      void onizlemeyiCiz();
    });
    return h('label', { class: 'paylas-secenek' }, girdi, h('span', null, ad(tur)));
  });

  dugme.addEventListener('click', async () => {
    const tur = secili;
    dugme.disabled = true;
    durum.textContent = t('paylas_hazirlaniyor');
    try {
      const blob = await kartBlob(await al(tur));
      const dosyaAdi = `final-cut-${st.year}-${tur}.png`;
      const dosya = new File([blob], dosyaAdi, { type: 'image/png' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [dosya] })) {
        try {
          await navigator.share({ files: [dosya], title: t('marka') });
          durum.textContent = t('paylas_paylasildi');
        } catch (e) {
          // Kullanıcı paylaşım sayfasını kapattı: hata değil.
          durum.textContent = e instanceof DOMException && e.name === 'AbortError' ? '' : t('paylas_hata');
        }
      } else {
        const url = URL.createObjectURL(blob);
        const a = h('a', { href: url, download: dosyaAdi });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        durum.textContent = t('paylas_indirildi');
      }
    } catch {
      durum.textContent = t('paylas_hata');
    } finally {
      dugme.disabled = false;
    }
  });

  const kok = h(
    'div',
    { class: 'paylas' },
    h('h3', { class: 'paylas-baslik' }, t('paylas_baslik')),
    h('fieldset', { class: 'paylas-secimler' }, h('legend', { class: 'sr-only' }, t('paylas_baslik')), ...secenekler),
    h('div', { class: 'paylas-onizleme-kap' }, onizleme),
    dugme,
    durum,
    altEylemler ?? null,
  );
  // Önizleme yalnızca slayt görününce çizilir (tüm slaytlar baştan üretilir; poster/yazı tipi yükü gereksiz olmasın).
  const gozlemci = new IntersectionObserver((kayitlar) => {
    if (kayitlar.some((k) => k.isIntersecting)) {
      gozlemci.disconnect();
      void onizlemeyiCiz();
    }
  });
  gozlemci.observe(kok);
  return kok;
}
