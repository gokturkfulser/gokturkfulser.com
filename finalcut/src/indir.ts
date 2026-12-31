// Kapanıştaki "Sayfaları ve videoyu indir" düğmesi. Panel, çizici ve video kodlayıcı ancak tıklanınca yüklenir.
import type { Stats } from './api.ts';
import { h } from './dom.ts';
import { t } from './metinler.ts';

let kapatici: (() => void) | null = null;

/** Panel açık mı: story klavye kısayolları bu sırada çalışmaz. */
export const panelAcik = (): boolean => kapatici !== null;

/** Story kapanırken: paneli ve süren üretimi durdurur. */
export function durdurIndirme(): void {
  kapatici?.();
}

// Yeni sürüm yayınlanınca eski panel dosyası silinir (parmak izli ad): deploy öncesi açılmış sayfada import 404 alır.
// Sayfa bir kez yenilenir (adres ?s= ile aynı slaytta kalır) ve panel kendiliğinden açılır; ikinci hatada mesaj gösterilir.
const YENILE_ANAHTAR = 'finalcut-indir-ac';
let yenilendi = false;

function yenileyipAc(): boolean {
  if (yenilendi) return false;
  try {
    sessionStorage.setItem(YENILE_ANAHTAR, '1');
  } catch {
    return false; // depolama yoksa sonsuz yenileme riski: mesaj gösterilir
  }
  location.reload();
  return true;
}

function yenilemedenMi(): boolean {
  try {
    const v = sessionStorage.getItem(YENILE_ANAHTAR) === '1';
    sessionStorage.removeItem(YENILE_ANAHTAR);
    return v;
  } catch {
    return false;
  }
}

export function indirDugmesi(st: Stats, yol: string): HTMLElement {
  const dugme = h('button', { type: 'button', class: 'ikincil indir-ac', 'aria-haspopup': 'dialog' }, t('indir_ac'));
  const ac = async (): Promise<void> => {
    const kart = dugme.closest<HTMLElement>('.kart-9-16');
    if (!kart || kapatici) return;
    dugme.disabled = true;
    dugme.textContent = t('indir_ac');
    const modul = await import('./indir-panel.ts').catch(() => null);
    if (!modul) {
      if (yenileyipAc()) return;
      dugme.textContent = t('indir_yuklenemedi');
      dugme.disabled = false;
      return;
    }
    dugme.disabled = false;
    if (!dugme.isConnected || kapatici) return;
    kapatici = modul.panelAc(kart, st, yol, () => {
      kapatici = null;
      dugme.focus();
    });
  };
  dugme.addEventListener('click', () => void ac());
  if (yenilemedenMi()) {
    yenilendi = true;
    const g = new IntersectionObserver((k) => {
      if (!k.some((x) => x.isIntersecting)) return;
      g.disconnect();
      void ac();
    });
    g.observe(dugme);
  }
  return dugme;
}
