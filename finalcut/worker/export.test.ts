import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from './index.ts';
import { EXPORT_HEDEF } from './rota.ts';

const env = { ASSETS: { fetch: async () => new Response('x') } } as never;

for (const yol of ['/export', '/export/']) {
  test(`${yol}: 302 ile Letterboxd export sayfasına, güvenlik başlıklarıyla`, async () => {
    const r = await worker.fetch(new Request(`https://finalcut.gokturkfulser.com${yol}`), env);
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), 'https://letterboxd.com/settings/data/');
    assert.equal(EXPORT_HEDEF, 'https://letterboxd.com/settings/data/');
    assert.match(r.headers.get('content-security-policy') ?? '', /default-src 'self'/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  });
}

test('/export yalnızca GET/HEAD: POST 405', async () => {
  const r = await worker.fetch(new Request('https://finalcut.gokturkfulser.com/export', { method: 'POST' }), env);
  assert.equal(r.status, 405);
});
