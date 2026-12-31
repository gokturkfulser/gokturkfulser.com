// Ana sayfa (/) ve içe aktarma ilerlemesi (/import/<id>). Tüm metin metinler.ts'ten.
import { atifBlogu, markaYazisi } from './atif.ts';
import { renkKutusu } from './slayt.ts';
import { ORNEK_PALET } from './tema.ts';
import {
  ApiError,
  baslatScrape,
  getImport,
  tokenKaydet,
  yukleZip,
  type ImportStatus,
} from './api.ts';
import type { Kullanim } from './ayar.ts';
import { sureTahmini } from './bicim.ts';
import { dilBagi } from './dilbag.ts';
import { h } from './dom.ts';
import { ana, git, importYolu, storyYolu, type KaynakYolu } from './yollar.ts';
import { asamaMetni, hataMetni, sayi, t } from './metinler.ts';

const VARSAYILAN_YIL = 2026;
const LETTERBOXD_EXPORT = 'https://letterboxd.com/settings/data/';

/** Dokunmatik + dar ekran: Letterboxd uygulaması bağlantıyı yakalayabilir, bu yüzden adım adım rehber gösterilir. */
export function mobilMi(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches && window.matchMedia('(max-width: 820px)').matches;
  } catch {
    return false;
  }
}

/** Form durumu uygulamadan dönüldüğünde (sayfa yeniden yüklense de) kaybolmasın: sessionStorage. */
const FORM_ANAHTAR = 'finalcut-form';
function formDurumu(): { ad?: string; yil?: string; acik?: boolean } {
  try {
    return JSON.parse(sessionStorage.getItem(FORM_ANAHTAR) ?? '{}');
  } catch {
    return {};
  }
}
function formDurumuYaz(parca: { ad?: string; yil?: string; acik?: boolean }): void {
  try {
    sessionStorage.setItem(FORM_ANAHTAR, JSON.stringify({ ...formDurumu(), ...parca }));
  } catch {
    /* depolama kapalıysa durum yalnızca bellekte kalır */
  }
}

export function exportRehberi(): HTMLElement {
  const durum = h('p', { class: 'lp-rehber-durum', role: 'status', 'aria-live': 'polite' });
  const adres = h('input', { class: 'lp-rehber-adres', type: 'text', readonly: '', value: LETTERBOXD_EXPORT, 'aria-label': LETTERBOXD_EXPORT, hidden: '' });
  const kopyala = h('button', { type: 'button', class: 'lp-rehber-buton' }, t('lp_rehber_1_kopyala'));
  const elleGoster = (): void => {
    adres.hidden = false;
    durum.textContent = t('lp_rehber_1_elle');
    adres.focus();
    adres.select();
  };
  kopyala.addEventListener('click', async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('yok');
      await navigator.clipboard.writeText(LETTERBOXD_EXPORT);
      kopyala.textContent = t('lp_rehber_1_kopyalandi');
      durum.textContent = '';
      window.setTimeout(() => (kopyala.textContent = t('lp_rehber_1_kopyala')), 2500);
    } catch {
      elleGoster();
    }
  });
  return h(
    'section',
    { class: 'lp-rehber', 'aria-label': t('lp_rehber_baslik') },
    h(
      'ol',
      { class: 'lp-rehber-adimlar' },
      h('li', null, h('span', { class: 'lp-rehber-no', 'aria-hidden': 'true' }, '1'), h('div', null, h('p', { class: 'lp-rehber-metin' }, t('lp_rehber_1')), kopyala, adres, durum)),
      h('li', null, h('span', { class: 'lp-rehber-no', 'aria-hidden': 'true' }, '2'), h('div', null, h('p', { class: 'lp-rehber-metin' }, t('lp_rehber_2')))),
      h('li', null, h('span', { class: 'lp-rehber-no', 'aria-hidden': 'true' }, '3'), h('div', null, h('p', { class: 'lp-rehber-metin' }, t('lp_rehber_3')))),
    ),
    h('p', { class: 'lp-rehber-ikincil' }, h('a', { href: '/export', target: '_blank', rel: 'noopener noreferrer' }, t('lp_rehber_dogrudan'))),
  );
}

export function sayfa(kok: HTMLElement, ...icerik: (Node | null)[]): void {
  kok.replaceChildren(
    h('div', { class: 'sayfa' }, h('div', { class: 'sayfa-ust' }, dilBagi()), ...icerik),
  );
}

const hataKutusu = (metin: string): HTMLElement => h('p', { class: 'hata', role: 'alert' }, metin);

function apiHatasi(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 413) return t('zip_cok_buyuk');
    const dk = e.retryAfter ? Math.ceil(e.retryAfter / 60) : 10;
    return hataMetni(e.code, { minutes: dk });
  }
  return hataMetni('bilinmeyen');
}

// ---------- ana sayfa (/) ----------
// Açılış: üstte 5 renk bandı (yavaşça kayar), "Final Cut · yıl", başlık, açıklama, siyah pill buton (dosya seçici),
// export adımı + bağlantısı, en altta bağlantısızlık notu. Sayfanın her yerine ZIP bırakılabilir.
let birakIptal: AbortController | null = null;

function zipMi(f: File): boolean {
  return /\.zip$/i.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-zip-compressed';
}

export function anaSayfa(kok: HTMLElement, sekme: 'kullanici' | 'zip', scrapeAcik = true, kullanim: Kullanim | null = null): void {
  const mesaj = h('div', { class: 'mesaj', role: 'status', 'aria-live': 'polite' });

  async function zipYukle(f: File): Promise<void> {
    mesaj.replaceChildren();
    if (!zipMi(f)) {
      mesaj.replaceChildren(hataKutusu(t('lp_zip_degil')));
      return;
    }
    if (f.size > 20 * 1024 * 1024) {
      mesaj.replaceChildren(hataKutusu(t('zip_cok_buyuk')));
      return;
    }
    mesaj.replaceChildren(h('p', { class: 'lp-bilgi' }, t('lp_yukleniyor')));
    try {
      const olusan = await yukleZip(f);
      if (olusan.snapshot_id) tokenKaydet(olusan.snapshot_id, olusan.owner_token);
      git(importYolu(olusan.id));
    } catch (e) {
      mesaj.replaceChildren(hataKutusu(apiHatasi(e)));
    }
  }

  const dosya = h('input', { id: 'dosya', name: 'dosya', type: 'file', accept: '.zip,application/zip', class: 'lp-dosya' });
  dosya.addEventListener('change', () => {
    const f = dosya.files?.[0];
    if (f) void zipYukle(f);
    dosya.value = '';
  });
  const buton = h('label', { class: 'lp-buton', for: 'dosya' }, t('lp_buton'));

  // sayfanın her yerine bırakma (yalnızca bu sayfada)
  birakIptal?.abort();
  birakIptal = new AbortController();
  const sinyal = birakIptal.signal;
  const birakKatman = h('div', { class: 'lp-birak', 'aria-hidden': 'true' }, h('p', null, t('lp_birak_aktif')));
  let sayac = 0;
  const dosyaVar = (ev: DragEvent): boolean => !!ev.dataTransfer && [...ev.dataTransfer.types].includes('Files');
  window.addEventListener('dragenter', (ev) => { if (dosyaVar(ev)) { sayac += 1; birakKatman.classList.add('acik'); } }, { signal: sinyal });
  window.addEventListener('dragleave', (ev) => { if (dosyaVar(ev)) { sayac = Math.max(0, sayac - 1); if (sayac === 0) birakKatman.classList.remove('acik'); } }, { signal: sinyal });
  window.addEventListener('dragover', (ev) => { if (dosyaVar(ev)) ev.preventDefault(); }, { signal: sinyal });
  window.addEventListener(
    'drop',
    (ev) => {
      if (!dosyaVar(ev)) return;
      ev.preventDefault();
      sayac = 0;
      birakKatman.classList.remove('acik');
      const f = ev.dataTransfer?.files?.[0];
      if (f) void zipYukle(f);
    },
    { signal: sinyal },
  );

  // kullanıcı adıyla alım yalnızca servis açıksa görünür (SCRAPE_ENABLED)
  let kullaniciBolumu: HTMLElement | null = null;
  if (scrapeAcik) {
    const adAlani = h('input', {
      id: 'ad',
      name: 'ad',
      type: 'text',
      required: '',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      pattern: '[A-Za-z0-9_]{2,32}',
      placeholder: t('yer_tutucu_kullanici'),
    });
    const kayitli = formDurumu();
    const yilAlani = h('input', { id: 'yil', name: 'yil', type: 'number', required: '', min: '1990', max: '2100', value: kayitli.yil || String(VARSAYILAN_YIL) });
    if (kayitli.ad) adAlani.value = kayitli.ad;
    adAlani.addEventListener('input', () => formDurumuYaz({ ad: adAlani.value }));
    yilAlani.addEventListener('input', () => formDurumuYaz({ yil: yilAlani.value }));
    const form = h(
      'form',
      { id: 'panel-kullanici' },
      h('p', null, t('kullanici_giris')),
      h('label', { for: 'ad' }, t('etiket_kullanici')),
      adAlani,
      h('label', { for: 'yil' }, t('etiket_yil')),
      yilAlani,
      h('button', { type: 'submit' }, t('dugme_ice_aktar')),
    );
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      mesaj.replaceChildren();
      try {
        const is = await baslatScrape(adAlani.value.trim(), Number(yilAlani.value));
        git(importYolu(is.id));
      } catch (e) {
        mesaj.replaceChildren(hataKutusu(apiHatasi(e)));
      }
    });
    kullaniciBolumu = h('details', { class: 'lp-kullanici', ...(sekme === 'kullanici' || kayitli.acik ? { open: '' } : {}) }, h('summary', null, t('sekme_kullanici')), form);
    kullaniciBolumu.addEventListener('toggle', () => formDurumuYaz({ acik: (kullaniciBolumu as HTMLDetailsElement).open }));
  }

  const bantlar = h(
    'div',
    { class: 'lp-bantlar', 'aria-hidden': 'true' },
    h('div', { class: 'lp-bant-serit' }, ...[...ORNEK_PALET, ...ORNEK_PALET].map((c) => renkKutusu('lp-bant', c))),
  );

  const mobil = mobilMi();
  sayfa(
    kok,
    bantlar,
    h(
      'main',
      { class: 'lp-ic' },
      h('p', { class: 'lp-ust' }, t('lp_ust', { year: VARSAYILAN_YIL })),
      h('h1', { class: 'lp-baslik' }, t('lp_baslik')),
      h('p', { class: 'lp-aciklama' }, t('lp_aciklama')),
      mobil ? exportRehberi() : null,
      h('div', { class: 'lp-eylem' }, dosya, buton),
      mobil ? null : h('p', { class: 'lp-adim' }, t('lp_adim'), ' ', h('a', { href: LETTERBOXD_EXPORT, target: '_blank', rel: 'noopener noreferrer' }, t('lp_export_link'))),
      mobil ? null : h('p', { class: 'lp-birak-not' }, t('lp_birak')),
      mesaj,
      kullaniciBolumu,
      kullanim
        ? h(
            'dl',
            { class: 'lp-sayac' },
            h('div', null, h('dt', null, t('lp_sayac_hikaye')), h('dd', null, sayi(kullanim.hikaye))),
            h('div', null, h('dt', null, t('lp_sayac_film', { year: kullanim.yil })), h('dd', null, sayi(kullanim.film))),
          )
        : null,
      h(
        'section',
        { class: 'lp-veri' },
        h('h2', null, t('lp_veri_baslik')),
        h('ul', null, ...(['lp_veri_ne', 'lp_veri_sure', 'lp_veri_kim', 'lp_veri_sil', 'lp_veri_olcum'] as const).map((k) => h('li', null, t(k)))),
      ),
      h('details', { class: 'lp-gizlilik' }, h('summary', null, t('lp_gizlilik')), h('p', null, t('not_zip'))),
    ),
    h('footer', { class: 'lp-alt' }, h('p', null, t('lp_alt')), markaYazisi(true), atifBlogu()),
    birakKatman,
  );
}

// ---------- /import/<id> ----------
function siraNotu(is: ImportStatus): HTMLElement | null {
  if (is.kind !== 'scrape') return null;
  const kutu = h('div', { class: 'sira' });
  if (is.queue_position !== null) kutu.append(h('p', null, t('sira_yer', { n: is.queue_position })));
  if (is.wait_reason === 'breaker') kutu.append(h('p', null, t('sira_breaker')));
  else if (is.wait_reason === 'budget') kutu.append(h('p', null, t('sira_budget')));
  if (is.estimated_wait_seconds !== null) {
    kutu.append(h('p', null, t('sira_bekleme', { sure: sureTahmini(is.estimated_wait_seconds) })));
  }
  if (is.wait_reason) {
    kutu.append(
      h(
        'p',
        null,
        t('sira_zip_once'),
        h('a', { href: ana('zip') }, t('sira_zip_link')),
        t('sira_zip_sonra'),
      ),
    );
  }
  return kutu.childElementCount ? kutu : null;
}

// Yakın zamanda alınmış veri yeniden kullanıldıysa "X önce alındı".
function tazeNotu(is: ImportStatus): HTMLElement | null {
  if (is.kind !== 'scrape' || !is.finished_at) return null;
  const sn = (Date.now() - new Date(is.finished_at + 'Z').getTime()) / 1000;
  if (sn < 90) return null;
  const once = sn < 3600 ? t('taze_dk', { n: Math.round(sn / 60) }) : t('taze_sa', { n: Math.round(sn / 3600) });
  return h('p', { class: 'ozet' }, t('taze_not', { once }));
}

let zamanlayici: number | undefined;

export function durdurPolling(): void {
  if (zamanlayici !== undefined) window.clearTimeout(zamanlayici);
  zamanlayici = undefined;
  birakIptal?.abort();
  birakIptal = null;
}

export function ilerleme(kok: HTMLElement, id: string): void {
  const stage = h('p', { class: 'stage', role: 'status', 'aria-live': 'polite' }, asamaMetni('starting', null, null));
  const bar = h('progress', { max: '100', value: '0', 'aria-label': t('ilerleme_alt') });
  const yuzde = h('span', { class: 'yuzde' }, '0%');
  const alan = h('div', { class: 'durum' });
  sayfa(
    kok,
    h(
      'main',
      { class: 'ilerleme-sayfa' },
      h('p', { class: 'lp-ust' }, t('lp_ust', { year: VARSAYILAN_YIL })),
      h('h1', { class: 'lp-baslik ilerleme-baslik' }, t('ilerleme_baslik')),
      h('div', { class: 'bar' }, bar, yuzde),
      stage,
      alan,
      h('p', null, h('a', { href: ana() }, t('basa_don'))),
    ),
  );

  const guncelle = async () => {
    let is: ImportStatus;
    try {
      is = await getImport(id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        stage.textContent = '';
        alan.replaceChildren(hataKutusu(t('import_yok')));
        return;
      }
      alan.replaceChildren(hataKutusu(`${apiHatasi(e)} ${t('yeniden_deneniyor')}`));
      zamanlayici = window.setTimeout(guncelle, 2000);
      return;
    }
    alan.replaceChildren();
    bar.value = is.progress;
    yuzde.textContent = `${is.progress}%`;
    stage.textContent = asamaMetni(is.status === 'pending' ? 'queued' : is.stage_code, is.stage_current, is.stage_total);
    if (is.status === 'pending') {
      const sira = siraNotu(is);
      if (sira) alan.append(sira);
    }
    if (is.status === 'failed') {
      stage.textContent = '';
      alan.append(hataKutusu(hataMetni(is.error_code)));
      if (is.error_code === 'letterboxd_blocked' || is.error_code === 'scrape_disabled') {
        alan.append(h('p', null, h('a', { href: ana('zip'), class: 'lp-buton lp-buton-link' }, t('zip_sekmesine_git'))));
      }
      return;
    }
    const kullanici = is.username ?? '';
    const kaynak: KaynakYolu = is.snapshot_id ? { tur: 'z', anahtar: is.snapshot_id } : { tur: 'u', anahtar: kullanici };
    // Önce istenen yıl hazır olunca (ready_year) story açılabilir; öbür yıllar arka planda sürer.
    const hazirYil = is.ready_year ?? (is.status === 'done' ? is.year : null);
    if (hazirYil) {
      const once = tazeNotu(is);
      if (once) alan.append(once);
      alan.append(h('p', { class: 'ilerleme-hazir' }, t('ilerleme_hazir', { year: hazirYil })));
      alan.append(h('p', null, h('a', { href: storyYolu(kaynak, hazirYil), class: 'lp-buton lp-buton-link' }, t('ilerleme_ac'))));
      if (is.status === 'running') {
        stage.textContent = t('ilerleme_arka_plan', { pct: is.background_progress ?? is.progress });
      } else {
        bar.value = 100;
        yuzde.textContent = '100%';
        stage.textContent = '';
        const yil = h('input', { id: 'yil2', type: 'number', min: '1990', max: '2100', value: String(hazirYil) });
        const form = h('form', { class: 'baska-yil' }, h('label', { for: 'yil2' }, t('bitti_yil_sor', { user: kullanici })), yil, h('button', { type: 'submit' }, t('bitti_yil_ac')));
        form.addEventListener('submit', (ev) => {
          ev.preventDefault();
          git(storyYolu(kaynak, Number(yil.value)));
        });
        alan.append(form);
        return;
      }
    } else if (is.status === 'done') {
      // yıl belirtilmemiş eski kayıt: hangi yıl?
      bar.value = 100;
      const yil = h('input', { id: 'yil2', type: 'number', min: '1990', max: '2100', value: String(VARSAYILAN_YIL) });
      const form = h('form', { class: 'baska-yil' }, h('label', { for: 'yil2' }, t('bitti_yil_sor', { user: kullanici })), yil, h('button', { type: 'submit' }, t('bitti_yil_ac')));
      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        git(storyYolu(kaynak, Number(yil.value)));
      });
      alan.append(form);
      return;
    }
    zamanlayici = window.setTimeout(guncelle, 2000);
  };
  void guncelle();
}
