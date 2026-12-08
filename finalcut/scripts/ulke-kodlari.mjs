// world-atlas ülke kimlikleri ISO 3166-1 NUMERİK koddur; servis alpha-2 döner. Bu betik
// world-countries (yalnızca geliştirme bağımlılığı) verisinden src/ulke-kodlari.ts üretir.
// Çalıştırma: pnpm --filter lab-wrapped ulkeler
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ulkeler = JSON.parse(
  readFileSync(fileURLToPath(new URL('../node_modules/world-countries/countries.json', import.meta.url)), 'utf8'),
);
const satirlar = ulkeler
  .filter((u) => u.ccn3 && u.cca2)
  .sort((a, b) => a.ccn3.localeCompare(b.ccn3))
  .map((u) => `  '${u.ccn3}': '${u.cca2}',`);
const cikti = `// OTOMATİK ÜRETİLDİ (scripts/ulke-kodlari.mjs; kaynak: world-countries). Elle düzenleme.
// ISO 3166-1 numerik kod -> alpha-2 (world-atlas kimlikleri numeriktir).
export const NUMERIK_ALFA2: Record<string, string> = {
${satirlar.join('\n')}
};
`;
writeFileSync(fileURLToPath(new URL('../src/ulke-kodlari.ts', import.meta.url)), cikti);
console.log(`${satirlar.length} ülke yazıldı`);
