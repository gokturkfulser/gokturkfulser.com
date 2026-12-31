// "İndir" paneli: tüm sayfaların PNG'leri + hikâyenin tamamı MP4. Dinamik yüklenir (indir.ts).
// PNG'ler panel açılınca sırayla üretilir; video istenince. İkisi aynı anda çalışmaz (bellek ve işlemci).
import { zipSync } from 'fflate';
import type { Stats } from './api.ts';
import { sayfaListesi, type Sayfa } from './disa-ad.ts';
import { DisaSahne, Iptal, iptalse } from './disa-sahne.ts';
import { videoOlur, videoUret } from './disa-video.ts';
import { h } from './dom.ts';
import { dosyaKaydet, indir, paylas, paylasabilir, paylasimlaKaydet } from './kaydet.ts';
import { t, type Anahtar } from './metinler.ts';
import { odulSatirlari } from './ozet-veri.ts';
import { uygulamaIciNotu } from './uygulama-ici.ts';

const KUCUK_W = 200;

type Satir = { sayfa: Sayfa; ad: string; onizleme: HTMLCanvasElement; dugme: HTMLButtonElement; blob: Blob | null };

export function panelAc(kart: HTMLElement, st: Stats, yol: string, kapaninca: () => void): () => void {
  const genel = new AbortController();
  let videoIptal: AbortController | null = null;
  let sahne: DisaSahne | null = null;

  const baslikId = 'indir-baslik';
  const kapat = h('button', { type: 'button', class: 'kapat', 'aria-label': t('indir_kapat') }, '×');
  const durum = h('p', { class: 'indir-durum', role: 'status' });
  const hepsi = h('button', { type: 'button', class: 'dugme' }, t('indir_hepsi'));
  hepsi.disabled = true;
  const izgara = h('ul', { class: 'indir-izgara' });
  const video = h('div', { class: 'indir-video' });
  const panel = h(
    'div',
    { class: 'indir-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': baslikId },
    h('div', { class: 'indir-ust' }, h('h2', { id: baslikId, class: 't-baslik' }, t('indir_baslik')), kapat),
    uygulamaIciNotu(),
    video,
    h('h3', { class: 'indir-alt' }, t('indir_sayfalar')),
    hepsi,
    durum,
    izgara,
  );

  // ---------- kapanma ve odak ----------
  const arka = [...kart.children].filter((e): e is HTMLElement => e instanceof HTMLElement);
  const bitir = (): void => {
    if (genel.signal.aborted) return;
    genel.abort();
    videoIptal?.abort();
    document.removeEventListener('keydown', tus, true);
    for (const e of arka) e.inert = false;
    panel.remove();
    kapaninca();
  };
  const tus = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      bitir();
    } else if (ev.key === 'Tab') {
      // odak panelde döner
      const o = [...panel.querySelectorAll<HTMLElement>('button:not(:disabled)')];
      const ilk = o[0];
      const son = o.at(-1);
      if (ev.shiftKey ? document.activeElement === ilk : document.activeElement === son) {
        ev.preventDefault();
        (ev.shiftKey ? son : ilk)?.focus();
      }
    }
  };
  document.addEventListener('keydown', tus, true);
  kapat.addEventListener('click', bitir);

  // ---------- sayfalar ----------
  const kaydet = async (is: () => Promise<unknown>, yer: HTMLElement = durum): Promise<void> => {
    try {
      const sonuc = await is();
      // tarayıcı indirmenin bittiğini bildirmez: "kaydedildi" denmez
      if (sonuc === 'indirildi') yer.textContent = t('paylas_indirildi');
    } catch {
      yer.textContent = t('indir_hata');
    }
  };
  let satirlar: Satir[] = [];

  const satirKur = (sayfa: Sayfa): Satir => {
    const ad = sayfa.anahtar === 'oduller' ? odulSatirlari(st)[sayfa.alt].etiket : t(`sayfa_${sayfa.anahtar}` as Anahtar);
    const onizleme = h('canvas', { class: 'indir-kucuk', width: KUCUK_W, height: Math.round((KUCUK_W * 16) / 9), 'aria-hidden': 'true' });
    const dugme = h('button', { type: 'button', class: 'indir-sayfa', 'aria-label': t('indir_sayfa', { ad }) }, onizleme, h('span', null, ad));
    dugme.disabled = true;
    const satir: Satir = { sayfa, ad, onizleme, dugme, blob: null };
    dugme.addEventListener('click', () => void kaydet(() => dosyaKaydet(satir.blob!, sayfa.dosya)));
    izgara.append(h('li', null, dugme));
    return satir;
  };

  hepsi.addEventListener('click', () => {
    void kaydet(async () => {
      const dosyalar = satirlar.map((s) => new File([s.blob!], s.sayfa.dosya, { type: 'image/png' }));
      if (paylasimlaKaydet() && paylasabilir(dosyalar)) {
        return paylas(dosyalar);
      }
      // PNG zaten sıkışık: yalnızca paketlenir. Senkron API (asenkron olan blob: worker açar, CSP engeller).
      const icerik: Record<string, Uint8Array> = {};
      for (const s of satirlar) icerik[s.sayfa.dosya] = new Uint8Array(await s.blob!.arrayBuffer());
      indir(new Blob([zipSync(icerik, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), `final-cut-${st.year}.zip`);
      return 'indirildi';
    });
  });

  const pngler = async (): Promise<void> => {
    sahne = new DisaSahne(st, yol);
    const { slaytlar } = sahne;
    satirlar = sayfaListesi(slaytlar.map((s) => s.anahtar), st).map(satirKur);
    let hazir = 0;
    durum.textContent = t('indir_hazirlaniyor', { n: 0, total: satirlar.length });
    for (const [i, s] of slaytlar.entries()) {
      await sahne.sayfalar(s, async (alt) => {
        iptalse(genel.signal);
        const satir = satirlar.find((x) => x.sayfa.slayt === i && x.sayfa.alt === alt);
        if (!satir) return;
        const c = satir.onizleme.getContext('2d')!;
        c.imageSmoothingQuality = 'high';
        c.drawImage(sahne!.canvas, 0, 0, satir.onizleme.width, satir.onizleme.height);
        satir.blob = await sahne!.blob();
        iptalse(genel.signal);
        satir.dugme.disabled = false;
        durum.textContent = t('indir_hazirlaniyor', { n: ++hazir, total: satirlar.length });
      });
    }
    satirlar = satirlar.filter((s) => s.blob);
    hepsi.disabled = false;
    durum.textContent = '';
  };

  // ---------- video ----------
  const videoDugme = h('button', { type: 'button', class: 'dugme' }, t('indir_video'));
  const videoDurum = h('p', { class: 'indir-durum', role: 'status' });
  const cubuk = h('progress', { class: 'indir-cubuk', max: 100, value: 0, 'aria-label': t('indir_video_ilerleme') });
  const iptalDugme = h('button', { type: 'button', class: 'ikincil' }, t('indir_iptal'));

  const videoBasla = async (): Promise<void> => {
    videoIptal = new AbortController();
    const { signal } = videoIptal;
    cubuk.value = 0;
    videoDurum.textContent = t('indir_video_suruyor');
    video.replaceChildren(cubuk, videoDurum, iptalDugme);
    iptalDugme.focus();
    let kilit: WakeLockSentinel | null = null;
    const kilitle = async (): Promise<void> => {
      if (document.hidden) return;
      kilit = (await navigator.wakeLock?.request('screen').catch(() => null)) ?? null;
      if (signal.aborted) void kilit?.release();
    };
    document.addEventListener('visibilitychange', kilitle);
    void kilitle();
    const vs = new DisaSahne(st, yol);
    try {
      const blob = await videoUret(vs, signal, (o) => {
        cubuk.value = Math.round(o * 100);
      });
      // paylaşım taze bir dokunuş ister: ayrı "Kaydet" düğmesi
      const kaydetDugme = h('button', { type: 'button', class: 'dugme' }, t('indir_video_kaydet'));
      kaydetDugme.addEventListener('click', () => void kaydet(() => dosyaKaydet(blob, `final-cut-${st.year}.mp4`), videoDurum));
      videoDurum.textContent = t('indir_video_hazir', { mb: Math.max(1, Math.round(blob.size / 1e6)) });
      video.replaceChildren(kaydetDugme, videoDurum);
      kaydetDugme.focus();
    } catch (e) {
      if (genel.signal.aborted) return;
      videoDurum.textContent = e instanceof Iptal ? '' : t('indir_video_hata');
      video.replaceChildren(videoDugme, videoDurum);
      videoDugme.focus();
    } finally {
      vs.birak();
      document.removeEventListener('visibilitychange', kilitle);
      void (kilit as WakeLockSentinel | null)?.release();
      videoIptal = null;
    }
  };
  videoDugme.addEventListener('click', () => void videoBasla());
  iptalDugme.addEventListener('click', () => videoIptal?.abort());

  // ---------- açılış ----------
  for (const e of arka) e.inert = true;
  kart.append(panel);
  kapat.focus();
  videoDugme.disabled = true;
  video.append(videoDugme, videoDurum);
  void videoOlur().then((olur) => {
    if (!olur) video.replaceChildren(h('p', { class: 'indir-durum' }, t('indir_video_yok')));
  });
  void pngler()
    .catch((e) => {
      if (!(e instanceof Iptal)) durum.textContent = t('indir_hata');
    })
    .finally(() => {
      sahne?.birak();
      sahne = null;
      videoDugme.disabled = false;
    });
  return bitir;
}
