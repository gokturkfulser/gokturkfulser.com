// Ana sayfa (/) ve içe aktarma ilerlemesi (/import/<id>). Tüm metin metinler.ts'ten.
import { atifBlogu, markaYazisi } from './atif.ts';
import {
  ApiError,
  baslatScrape,
  getImport,
  tokenKaydet,
  yukleZip,
  type ImportStatus,
} from './api.ts';
import { sureTahmini } from './bicim.ts';
import { dilBagi } from './dilbag.ts';
import { h } from './dom.ts';
import { ana, git, importYolu, storyYolu, type KaynakYolu } from './yollar.ts';
import { asamaMetni, hataMetni, t } from './metinler.ts';

const VARSAYILAN_YIL = 2026;
const LETTERBOXD_EXPORT = 'https://letterboxd.com/settings/data/';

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
export function anaSayfa(kok: HTMLElement, sekme: 'kullanici' | 'zip', scrapeAcik = true): void {
  const mesaj = h('div', { class: 'mesaj' });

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
  const yilAlani = h('input', {
    id: 'yil',
    name: 'yil',
    type: 'number',
    required: '',
    min: '1990',
    max: '2100',
    value: String(VARSAYILAN_YIL),
  });
  const formKullanici = h(
    'form',
    { id: 'panel-kullanici', role: 'tabpanel', 'aria-labelledby': 'sekme-kullanici' },
    h('p', null, t('kullanici_giris')),
    h('label', { for: 'ad' }, t('etiket_kullanici')),
    adAlani,
    h('label', { for: 'yil' }, t('etiket_yil')),
    yilAlani,
    h('button', { type: 'submit' }, t('dugme_ice_aktar')),
  );
  formKullanici.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    mesaj.replaceChildren();
    try {
      const is = await baslatScrape(adAlani.value.trim(), Number(yilAlani.value));
      git(importYolu(is.id));
    } catch (e) {
      mesaj.replaceChildren(hataKutusu(apiHatasi(e)));
    }
  });

  const dosya = h('input', {
    id: 'dosya',
    name: 'dosya',
    type: 'file',
    accept: '.zip,application/zip',
    required: '',
  });
  const formZip = h(
    'form',
    { id: 'panel-zip', role: 'tabpanel', 'aria-labelledby': 'sekme-zip' },
    h(
      'details',
      { open: '' },
      h('summary', null, t('zip_nasil')),
      h(
        'ol',
        null,
        h('li', null, t('zip_adim1')),
        h('li', null, t('zip_adim2')),
        h('li', null, t('zip_adim3')),
        h('li', null, t('zip_adim4')),
      ),
    ),
    h(
      'p',
      null,
      h(
        'a',
        { href: LETTERBOXD_EXPORT, target: '_blank', rel: 'noopener noreferrer' },
        t('zip_export_link'),
      ),
    ),
    h('p', null, t('zip_aciklama')),
    h('label', { for: 'dosya' }, t('etiket_zip')),
    dosya,
    h('button', { type: 'submit' }, t('dugme_yukle')),
  );
  formZip.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    mesaj.replaceChildren();
    const f = dosya.files?.[0];
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) {
      mesaj.replaceChildren(hataKutusu(t('zip_cok_buyuk')));
      return;
    }
    try {
      const olusan = await yukleZip(f);
      if (olusan.snapshot_id) tokenKaydet(olusan.snapshot_id, olusan.owner_token);
      git(importYolu(olusan.id));
    } catch (e) {
      mesaj.replaceChildren(hataKutusu(apiHatasi(e)));
    }
  });

  const tabKullanici = h(
    'button',
    { type: 'button', role: 'tab', id: 'sekme-kullanici', 'aria-controls': 'panel-kullanici' },
    t('sekme_kullanici'),
  );
  const tabZip = h(
    'button',
    { type: 'button', role: 'tab', id: 'sekme-zip', 'aria-controls': 'panel-zip' },
    t('sekme_zip'),
  );
  const sec = (s: 'kullanici' | 'zip') => {
    const k = s === 'kullanici';
    tabKullanici.setAttribute('aria-selected', String(k));
    tabZip.setAttribute('aria-selected', String(!k));
    tabKullanici.tabIndex = k ? 0 : -1;
    tabZip.tabIndex = k ? -1 : 0;
    formKullanici.hidden = !k;
    formZip.hidden = k;
  };
  tabKullanici.addEventListener('click', () => sec('kullanici'));
  tabZip.addEventListener('click', () => sec('zip'));
  for (const sekmeDugmesi of [tabKullanici, tabZip]) {
    sekmeDugmesi.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        const hedef = sekmeDugmesi === tabKullanici ? tabZip : tabKullanici;
        hedef.click();
        hedef.focus();
      }
    });
  }
  if (scrapeAcik) {
    sec(sekme);
  } else {
    // Kullanıcı adı yolu kapalı: sekme/form hiç gösterilmez, ZIP formu tek yol olur.
    formZip.removeAttribute('role');
    formZip.removeAttribute('aria-labelledby');
    formZip.hidden = false;
  }

  sayfa(
    kok,
    h('h1', null, t('uygulama_adi')),
    h('p', { class: 'ozet' }, t('ana_ozet')),
    scrapeAcik
      ? h(
          'div',
          { role: 'tablist', 'aria-label': t('sekmeler_etiketi'), class: 'sekmeler' },
          tabKullanici,
          tabZip,
        )
      : null,
    scrapeAcik ? formKullanici : null,
    formZip,
    mesaj,
    h(
      'section',
      { class: 'not' },
      h('h2', null, t('not_baslik')),
      scrapeAcik ? h('p', null, t('not_kullanici')) : null,
      h('p', null, t('not_zip')),
    ),
    markaYazisi(true),
    atifBlogu(),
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
}

export function ilerleme(kok: HTMLElement, id: string): void {
  const stage = h('p', { class: 'stage', role: 'status', 'aria-live': 'polite' }, asamaMetni('starting', null, null));
  const bar = h('progress', { max: '100', value: '0', 'aria-label': t('ilerleme_alt') });
  const yuzde = h('span', { class: 'yuzde' }, '0%');
  const alan = h('div', { class: 'durum' });
  sayfa(
    kok,
    h('h1', null, t('ilerleme_baslik')),
    h('div', { class: 'bar' }, bar, yuzde),
    stage,
    alan,
    h('p', null, h('a', { href: ana() }, t('basa_don'))),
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
      if (is.error_code === 'letterboxd_blocked') {
        alan.append(h('p', null, h('a', { href: ana('zip'), class: 'dugme' }, t('zip_sekmesine_git'))));
      }
      return;
    }
    if (is.status === 'done') {
      bar.value = 100;
      const once = tazeNotu(is);
      if (once) alan.append(once);
      const kullanici = is.username ?? '';
      const kaynak: KaynakYolu = is.snapshot_id ? { tur: 'z', anahtar: is.snapshot_id } : { tur: 'u', anahtar: kullanici };
      if (is.year) {
        alan.append(
          h('p', null, h('a', { href: storyYolu(kaynak, is.year), class: 'dugme' }, t('bitti_ac', { user: kullanici, year: is.year }))),
        );
      } else {
        const yil = h('input', { id: 'yil2', type: 'number', min: '1990', max: '2100', value: String(VARSAYILAN_YIL) });
        const form = h(
          'form',
          null,
          h('p', null, t('bitti_yil_sor', { user: kullanici })),
          h('label', { for: 'yil2' }, t('etiket_yil')),
          yil,
          h('button', { type: 'submit' }, t('bitti_yil_ac')),
        );
        form.addEventListener('submit', (ev) => {
          ev.preventDefault();
          git(storyYolu(kaynak, Number(yil.value)));
        });
        alan.append(form);
      }
      return;
    }
    zamanlayici = window.setTimeout(guncelle, 2000);
  };
  void guncelle();
}
