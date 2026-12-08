// Testlerde Vite'a özgü içe aktarmalar (font ?url vb.) boş bir dize modülüne çözülür.
import { register } from 'node:module';

const kanca = `
export async function load(url, ctx, next) {
  const yol = url.split('?')[0];
  if (['.woff2', '.woff', '.svg', '.png', '.jpg', '.jpeg', '.css'].some((e) => yol.endsWith(e))) {
    return { format: 'module', source: 'export default "";', shortCircuit: true };
  }
  return next(url, ctx);
}`;
register('data:text/javascript,' + encodeURIComponent(kanca), import.meta.url);
