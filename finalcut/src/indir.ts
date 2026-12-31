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

export function indirDugmesi(st: Stats, yol: string): HTMLElement {
  const dugme = h('button', { type: 'button', class: 'ikincil indir-ac', 'aria-haspopup': 'dialog' }, t('indir_ac'));
  dugme.addEventListener('click', async () => {
    const kart = dugme.closest<HTMLElement>('.kart-9-16');
    if (!kart || kapatici) return;
    dugme.disabled = true;
    try {
      const { panelAc } = await import('./indir-panel.ts');
      if (!dugme.isConnected || kapatici) return;
      const kapat = panelAc(kart, st, yol, () => {
        kapatici = null;
        dugme.focus();
      });
      kapatici = kapat;
    } catch {
      dugme.textContent = t('indir_yuklenemedi');
    } finally {
      dugme.disabled = false;
    }
  });
  return dugme;
}
