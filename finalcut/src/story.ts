// Story kabuğu: tam ekran slaytlar (mobilde tam ekran, masaüstünde ortada 9:16). Sağ/sol bölgeye dokunma, ok tuşları,
// üstte ilerleme çubukları; otomatik ilerleme yok. Slayt sırası sorguda: /u/x/2026?s=4.
//
// Hareket: her slaytın bir Oynatici'sı var; slayt aktif olunca animasyon başlar, ilk dokunuş/ok tuşu animasyonu SON HÂLİNE
// atlatır, ikincisi sonraki slayta geçer (slayt kendi dokunuşunu tüketebilir: ödüller zarfı). Slayttan çıkınca durur.
import { ApiError, getStats, type Kaynak, type Stats } from './api.ts';
import { sayfa } from './ana.ts';
import { dilBagi, dilBaglantilariniGuncelle } from './dilbag.ts';
import { h } from './dom.ts';
import { Oynatici } from './hareket.ts';
import { durdurIndirme, panelAcik } from './indir.ts';
import { ana, storyYolu } from './yollar.ts';
import { hataMetni, t } from './metinler.ts';
import { slaytlariUret } from './slaytlar.ts';

const onbellek = new Map<string, Promise<Stats>>();
let temizle: (() => void) | null = null;

export function durdurStory(): void {
  temizle?.();
  temizle = null;
}

function statsAl(k: Kaynak, yil: number): Promise<Stats> {
  const anahtar = `${k.tur}/${k.anahtar}/${yil}`;
  let p = onbellek.get(anahtar);
  if (!p) {
    p = getStats(k, yil);
    p.catch(() => onbellek.delete(anahtar));
    onbellek.set(anahtar, p);
  }
  return p;
}

export async function storyGorunum(kok: HTMLElement, kaynak: Kaynak, yil: number, ilk: number): Promise<void> {
  durdurStory();
  const yol = storyYolu(kaynak, yil);
  sayfa(kok, h('p', { role: 'status' }, t('yukleniyor')));
  let st: Stats;
  try {
    st = await statsAl(kaynak, yil);
  } catch (e) {
    sayfa(
      kok,
      h('h1', null, `${kaynak.tur === 'u' ? kaynak.anahtar : 'ZIP'} · ${yil}`),
      h('p', { class: 'hata', role: 'alert' }, hataMetni(e instanceof ApiError ? e.code : 'bilinmeyen')),
      h('p', null, h('a', { href: ana() }, t('basa_don'))),
    );
    return;
  }
  const slaytlar = slaytlariUret(st, yol);
  if (slaytlar.length === 0) {
    sayfa(kok, h('p', null, t('story_yok')), h('p', null, h('a', { href: ana() }, t('basa_don'))));
    return;
  }

  const oynaticilar = slaytlar.map(() => new Oynatici());
  let n = Math.min(Math.max(ilk, 0), slaytlar.length - 1);
  const sahne = h('div', { class: 'slayt', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const sayac = h('p', { class: 'sr-only', role: 'status' });
  const cubuklar = slaytlar.map(() => h('li', { class: 'cubuk' }));
  const onceki = h('button', { type: 'button', class: 'bolge onceki', 'aria-label': t('story_onceki') });
  const sonraki = h('button', { type: 'button', class: 'bolge sonraki', 'aria-label': t('story_sonraki') });
  const ipucu = h('p', { class: 'ipucu' }, t('story_ipucu'));
  const kart = h('div', { class: 'kart-9-16' });

  const git = (hedef: number, hashYaz = true): void => {
    oynaticilar[n]?.iptal();
    n = Math.min(Math.max(hedef, 0), slaytlar.length - 1);
    const s = slaytlar[n];
    const o = oynaticilar[n];
    // renkler: slayt kökünden değil kartın kendisinden gelir (üst çubuk, kapat düğmesi de aynı renkte)
    kart.style.setProperty('--zemin', s.tema.zemin);
    kart.style.setProperty('--on', s.tema.on);
    kart.style.setProperty('--ikincil', s.tema.ikincil);
    kart.style.setProperty('--vurgu', s.tema.vurgu);
    kart.dataset.slayt = s.anahtar;
    s.sifirla?.();
    sahne.replaceChildren(s.el);
    cubuklar.forEach((c, i) => {
      c.classList.toggle('gecti', i < n);
      c.classList.toggle('aktif', i === n);
    });
    onceki.disabled = n === 0;
    ipucu.hidden = n !== 0;
    sayac.textContent = t('story_sayac', { n: n + 1, total: slaytlar.length });
    if (hashYaz) {
      // replaceState hashchange tetiklemez: yönlendirici yeniden çizmez; dil bağlantısını elle güncelle.
      history.replaceState(null, '', `${yol}?s=${n + 1}`);
      dilBaglantilariniGuncelle();
    }
    // animasyon yerleşimden sonra başlar (ölçümler için); bu arada başka slayta geçildiyse başlamaz
    const bu = n;
    if (s.oynat) {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (n === bu && s.oynat) o.baslat(s.oynat);
        }),
      );
    }
  };

  const ileri = (): void => {
    const s = slaytlar[n];
    const o = oynaticilar[n];
    if (o.calisiyor()) {
      o.bitir(); // ilk dokunuş: animasyon son hâline atlar
      return;
    }
    if (s.dokun?.(o)) return; // slayt dokunuşu tüketti (ör. sıradaki ödül)
    if (n < slaytlar.length - 1) git(n + 1);
  };

  onceki.addEventListener('click', () => git(n - 1));
  sonraki.addEventListener('click', ileri);

  const tus = (ev: KeyboardEvent): void => {
    const hedef = ev.target as HTMLElement | null;
    if (ev.altKey || ev.ctrlKey || ev.metaKey || panelAcik()) return;
    if (hedef && /^(INPUT|TEXTAREA|SELECT)$/.test(hedef.tagName)) return;
    if (ev.key === 'Escape') {
      // açık "i" paneli varsa önce onu kapat
      const acik = sahne.querySelector<HTMLButtonElement>('.bilgi-dugme[aria-expanded="true"]');
      if (!acik) return;
      acik.click();
      acik.focus();
    } else if (ev.key === 'ArrowRight' || ev.key === 'PageDown') ileri();
    else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') git(n - 1);
    else if (ev.key === 'Home') git(0);
    else if (ev.key === 'End') git(slaytlar.length - 1);
    else return;
    ev.preventDefault();
  };
  document.addEventListener('keydown', tus);
  temizle = () => {
    durdurIndirme();
    document.removeEventListener('keydown', tus);
    for (const o of oynaticilar) o.yokEt();
  };

  kart.append(
    h('ol', { class: 'cubuklar', 'aria-hidden': 'true' }, ...cubuklar),
    h('div', { class: 'story-ust' }, dilBagi(), h('a', { href: ana(), class: 'kapat', 'aria-label': t('story_kapat'), title: t('story_kapat') }, '×')),
    sahne,
    onceki,
    sonraki,
    ipucu,
    sayac,
  );
  kok.replaceChildren(h('div', { class: 'story', role: 'region', 'aria-roledescription': 'carousel', 'aria-label': t('story_etiket') }, kart));
  git(n, true);
}
