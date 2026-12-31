import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';

const { window, document } = parseHTML('<!doctype html><html lang="en"><body></body></html>');
Object.assign(globalThis, { window, document });
const { uygulamaIciMi } = await import('./uygulama-ici.ts');

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const AND = 'Mozilla/5.0 (Linux; Android 15; SM-S921B';

test('uygulamaIciMi: uygulama içi tarayıcılar tanınır', () => {
  for (const ua of [
    `${IOS} Mobile/15E148 Instagram 390.0.0.28.85 (iPhone15,3; iOS 18_5; tr_TR)`,
    `${IOS} Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]`,
    `${IOS} Version/18.5 Mobile/15E148 Safari/604.1 Twitter for iPhone/11.0`,
    `${IOS} Mobile/15E148`,
    `${AND} Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0 Mobile Safari/537.36 Instagram 390.0`,
    `${AND}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0 Mobile Safari/537.36`,
  ])
    assert.equal(uygulamaIciMi(ua), true, ua);
});

test('uygulamaIciMi: gerçek tarayıcılarda not çıkmaz', () => {
  for (const ua of [
    `${IOS} Version/18.5 Mobile/15E148 Safari/604.1`,
    `${IOS} CriOS/140.0 Mobile/15E148 Safari/604.1`,
    `${IOS} FxiOS/140.0 Mobile/15E148 Safari/605.1.15`,
    `${AND}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36`,
    `${AND}) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0 Mobile Safari/537.36`,
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  ])
    assert.equal(uygulamaIciMi(ua), false, ua);
});
