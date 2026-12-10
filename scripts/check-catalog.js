// Checks src/ikea-catalog.json before every build. Run: npm run check-catalog
import { readFileSync } from 'node:fs';

const file = process.argv[2] || new URL('../src/ikea-catalog.json', import.meta.url);
const cat = JSON.parse(readFileSync(file, 'utf8'));
const errors = [];
const CATS = new Set(cat.categories?.map(c => c.id));

if (Object.keys(cat)[0] !== 'checked') errors.push('"checked" (the date the data was checked) must be the first field in the file');
if (cat.products.length && !/^\d{4}-\d{2}-\d{2}$/.test(cat.checked || '')) errors.push('"checked" must be a date like 2026-12-10');
if (!CATS.size) errors.push('"categories" is empty');

const ids = new Set();
cat.products.forEach((p, i) => {
  const at = `product ${i + 1} (${p.id || p.series || '?'})`;
  for (const k of ['id', 'series', 'desc', 'cat', 'color', 'url']) if (typeof p[k] !== 'string' || !p[k].trim()) errors.push(`${at}: "${k}" is missing`);
  for (const k of ['w', 'd', 'h', 'price']) if (!(typeof p[k] === 'number' && p[k] > 0)) errors.push(`${at}: "${k}" must be a positive number`);
  if (p.cat && !CATS.has(p.cat)) errors.push(`${at}: unknown category "${p.cat}"`);
  if (p.color && !/^#[0-9a-f]{6}$/i.test(p.color)) errors.push(`${at}: "color" must look like #a1b2c3`);
  if (p.url && !/^https:\/\/www\.ikea\.com\/il\/he\/p\//.test(p.url)) errors.push(`${at}: "url" must be an ikea.com/il/he/p/ product page`);
  if (ids.has(p.id)) errors.push(`${at}: duplicate id`);
  ids.add(p.id);
});

if (errors.length) {
  console.error('Catalog has problems:\n- ' + errors.join('\n- '));
  process.exit(1);
}
console.log(`Catalog OK: ${cat.products.length} products, checked ${cat.checked || '(not yet)'}`);
