import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Sunucudaki renk anahtarlarının hepsi arayüz sözlüğünde çevrilmiş olmalı (anahtar ham görünmesin)
test('sunucunun her renk anahtarı arayüz sözlüğünde var (en + tr)', () => {
  const py = readFileSync(new URL('../../services/wrapped/app/stats/ayarlar.py', import.meta.url), 'utf8');
  const anahtarlar = [...py.matchAll(/^\s+\("([a-z]+)", "#[0-9a-f]{6}"\),$/gm)].map((m) => m[1]);
  assert.ok(anahtarlar.length >= 40, `en az 40 ad: ${anahtarlar.length}`);
  // sözlükte olmayan anahtar ham döner; hiçbiri ham dönmemeli ("blush" gibi çevrilmişler hariç aynı olanlar bilinçli)
  const sozlukte = readFileSync(new URL('./metinler.ts', import.meta.url), 'utf8');
  for (const k of anahtarlar) assert.match(sozlukte, new RegExp(`\\b${k}: \\{ en: '[^']+', tr: '[^']+' \\}`), `${k} sözlükte yok`);
});
