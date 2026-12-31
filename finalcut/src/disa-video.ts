// Tüm hikâyenin MP4'ü: slaytlar sanal saatle kare kare çizilir ve WebCodecs (H.264) ile kodlanır; sessiz, 1080x1920, 30 fps.
import { BufferTarget, canEncodeVideo, CanvasSource, Mp4OutputFormat, Output, Quality } from 'mediabunny';
import { iptalse, type DisaSahne } from './disa-sahne.ts';
import { KART_H, KART_W } from './kart-duzen.ts';

export const FPS = 30;
const ADIM = 1000 / FPS;
const kalite = (): Quality => new Quality({ bitrate: 6_000_000 });

/** Animasyon bittikten sonra okuma süresi (sn). */
const BEKLE = 1.8;
const BEKLE_YOGUN: Record<string, number> = { hot: 3, ulkeler: 3, kisiler: 3.5, cikanlar: 3.5, favoriler: 3, jenerik: 4 };
const BEKLE_ODUL = 1.5;

export const videoOlur = (): Promise<boolean> =>
  typeof VideoEncoder === 'undefined' ? Promise.resolve(false) : canEncodeVideo('avc', { width: KART_W, height: KART_H, quality: kalite(), frameRate: FPS }).catch(() => false);

/** `ilerle`: 0–1. İptalde Iptal fırlatır; kodlayıcı her durumda kapanır. */
export async function videoUret(sahne: DisaSahne, sinyal: AbortSignal, ilerle: (oran: number) => void): Promise<Blob> {
  const hedef = new BufferTarget();
  const cikti = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: hedef });
  const kaynak = new CanvasSource(sahne.canvas, { codec: 'avc', quality: kalite(), keyFrameInterval: 2 });
  cikti.addVideoTrack(kaynak, { frameRate: FPS });
  let kare = 0;
  const yaz = async (): Promise<void> => {
    iptalse(sinyal);
    await kaynak.add(kare / FPS, 1 / FPS); // kodlayıcı doluysa bekletir
    kare++;
  };
  try {
    await cikti.start();
    const n = sahne.slaytlar.length;
    for (const [i, s] of sahne.slaytlar.entries()) {
      iptalse(sinyal);
      await sahne.kur(s);
      const o = sahne.oynatici();
      const oynat = async (): Promise<void> => {
        await o.durul();
        while (o.calisiyor()) {
          await sahne.kare();
          await yaz();
          await o.ilerlet(ADIM);
        }
        await sahne.kare(true); // son hâl
      };
      const bekle = async (sn: number): Promise<void> => {
        for (let k = 0; k < Math.round(sn * FPS); k++) await yaz();
      };
      try {
        if (s.oynat) o.baslat(s.oynat);
        await oynat();
        await bekle(s.dokun ? BEKLE_ODUL : (BEKLE_YOGUN[s.anahtar] ?? BEKLE));
        while (s.dokun?.(o)) {
          await oynat();
          await bekle(BEKLE_ODUL);
        }
      } finally {
        o.yokEt();
      }
      ilerle((i + 1) / n);
    }
    await cikti.finalize();
  } catch (e) {
    await cikti.cancel().catch(() => undefined);
    throw e;
  }
  return new Blob([hedef.buffer!], { type: 'video/mp4' });
}
