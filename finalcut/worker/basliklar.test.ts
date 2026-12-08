import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ANALITIK_BETIK, ANALITIK_VERI, CSP, SERVIS } from './basliklar.ts';

test('public/_headers CSP dizesi Worker ile aynı', () => {
  const dosya = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  const satir = dosya.split('\n').find((s) => s.trim().startsWith('Content-Security-Policy:'));
  assert.equal(satir?.trim(), `Content-Security-Policy: ${CSP}`);
});

test('CSP yalnızca servis ve Cloudflare Web Analytics adreslerini gevşetir, çerçevelenemez', () => {
  assert.ok(CSP.includes(`img-src 'self' ${SERVIS};`));
  assert.ok(CSP.includes(`script-src 'self' ${ANALITIK_BETIK};`));
  assert.ok(CSP.includes(`connect-src 'self' ${SERVIS} ${ANALITIK_VERI};`));
  // başka hiçbir direktifte harici adres yok
  const harici = CSP.match(/https:\/\/[a-z.]+/g)?.filter((u, i, a) => a.indexOf(u) === i).sort();
  assert.deepEqual(harici, [ANALITIK_BETIK, ANALITIK_VERI, SERVIS].sort());
  assert.ok(CSP.includes("frame-ancestors 'none'"));
  assert.ok(!CSP.includes('unsafe-'));
  assert.ok(!/blob:|data:/.test(CSP));
  for (const d of ['default-src', 'script-src', 'style-src', 'font-src']) assert.ok(CSP.includes(`${d} 'self'`));
});
