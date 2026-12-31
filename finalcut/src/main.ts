import './style.css';
import { anaSayfa, durdurPolling, ilerleme } from './ana.ts';
import { okuAyar } from './api.ts';
import type { ServisAyari } from './ayar.ts';
import { dilBaglantilariniGuncelle } from './dilbag.ts';
import { hamGorunum } from './ham.ts';
import { t } from './metinler.ts';
import { durdurStory, storyGorunum } from './story.ts';
import { baglantilariYakala, eskiHashiCevir, mevcutRota, yonlendiriciyiBagla } from './yollar.ts';

const kok = document.querySelector<HTMLElement>('#uygulama')!;

// Ana sayfa servis ayarına bağlıdır (kullanıcı adı yolu kapalı olabilir). Ayar bir kez okunur; okunamazsa
// güvenli varsayılan: yalnızca ZIP. Sayfa, yanıt beklenirken başka bir rotaya geçildiyse çizilmez.
let ayarSozu: Promise<ServisAyari> | null = null;
async function anaSayfaAc(sekme: 'kullanici' | 'zip'): Promise<void> {
  ayarSozu ??= okuAyar();
  const ayar = await ayarSozu;
  const simdiki = mevcutRota();
  if (simdiki && simdiki.tur !== 'ana') return;
  anaSayfa(kok, sekme, ayar.scrapeAcik, ayar.kullanim);
}

// Gerçek yollar (History API): /, /import/<id>, /u|z/<anahtar>/<yil>[/ham]; Türkçe /tr/ önekiyle. Slayt: ?s=<n>.
function yonlendir(): void {
  durdurPolling();
  durdurStory();
  const rota = mevcutRota();
  const sorgu = new URLSearchParams(location.search);

  if (rota?.tur === 'import') {
    ilerleme(kok, rota.anahtar);
  } else if (rota && (rota.tur === 'story' || rota.tur === 'ham')) {
    const kaynak = { tur: rota.kaynak, anahtar: rota.anahtar } as const;
    if (rota.tur === 'ham') void hamGorunum(kok, kaynak, rota.yil);
    else {
      const s = sorgu.get('s');
      void storyGorunum(kok, kaynak, rota.yil, s && /^\d+$/.test(s) ? Number(s) - 1 : 0);
    }
  } else {
    void anaSayfaAc(sorgu.get('sekme') === 'zip' ? 'zip' : 'kullanici');
  }
  document.title = t('uygulama_adi');
  window.scrollTo(0, 0);
  dilBaglantilariniGuncelle();
}

eskiHashiCevir();
yonlendiriciyiBagla(yonlendir);
baglantilariYakala();
window.addEventListener('popstate', yonlendir);
yonlendir();
