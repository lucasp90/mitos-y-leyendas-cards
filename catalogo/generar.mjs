// Genera catalog.json (formato compacto que leen la app y las webs) a partir de data/.
// Uso: node catalogo/generar.mjs [--check]
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const imageUrl = (product, number) => `https://api.myl.cl/static/cards/${product}/${number}.png`;

/** `cardsByProduct`: { [producto]: cartas de data/cartas/<producto>.json }. Devuelve los errores de los datos. */
export function validate({ products, lists }, cardsByProduct) {
  const errors = [];
  const ids = new Set();
  const known = Object.fromEntries(['races', 'rarities', 'types'].map((k) => [k, new Set(Object.values(lists[k]))]));
  const productIds = new Set(products.map((p) => p.id));
  if (productIds.size !== products.length) errors.push('Hay productos con el id repetido');
  for (const product of Object.keys(cardsByProduct)) {
    if (!productIds.has(Number(product))) errors.push(`data/cartas/${product}.json no tiene producto en data/productos.json`);
  }
  for (const [product, cards] of Object.entries(cardsByProduct)) {
    const files = new Set();
    for (const c of cards) {
      const label = `${product} #${c.number} ${c.name} (${c.id})`;
      if (!Number.isInteger(c.id) || c.id <= 0 || c.id > 2147483647) errors.push(`${label}: id inválido`);
      if (ids.has(c.id)) errors.push(`${label}: id repetido`);
      ids.add(c.id);
      if (typeof c.name !== 'string' || !c.name.trim()) errors.push(`${label}: falta el nombre`);
      if (typeof c.number !== 'string') errors.push(`${label}: number tiene que ser texto`);
      for (const [field, list] of [['race', 'races'], ['rarity', 'rarities'], ['type', 'types']]) {
        if (c[field] != null && !known[list].has(c[field])) errors.push(`${label}: ${field} "${c[field]}" no está en data/listas.json`);
      }
      if (c.saga != null && !lists.sagas.includes(c.saga)) errors.push(`${label}: saga "${c.saga}" no está en data/listas.json`);
      for (const field of ['cost', 'damage', 'total']) {
        if (c[field] != null && !Number.isInteger(c[field])) errors.push(`${label}: ${field} tiene que ser un entero`);
      }
      // Dos cartas con imagen no pueden usar el mismo archivo webp/<producto>/<key o number>.webp.
      const file = c.key ?? c.number;
      if (c.image !== '' && !c.hidden) {
        if (files.has(file)) errors.push(`${label}: otra carta del producto ya usa la imagen ${file}.webp`);
        files.add(file);
      }
    }
  }
  return errors;
}

/** Fila posicional: [id, producto, número, nombre, rareza, raza, tipo, coste, fuerza, habilidad, ambientación, imagen?, key?]. */
function compactRow(c, product, ids) {
  const row = [
    c.id, product, c.number, c.name, ids.rarities.get(c.rarity) ?? null, ids.races.get(c.race) ?? null,
    ids.types.get(c.type) ?? null, c.cost ?? null, c.damage ?? null, c.ability ?? null, c.flavour ?? null,
  ];
  if (c.key != null) row.push(c.image ?? imageUrl(product, c.key), c.key);
  else if (c.image != null) row.push(c.image);
  return row;
}

export function buildCatalog({ products, lists }, cardsByProduct) {
  const ids = Object.fromEntries(['races', 'rarities', 'types'].map((k) => [
    k, new Map(Object.entries(lists[k]).map(([id, name]) => [name, Number(id)])),
  ]));
  const printings = [], hidden = [], totals = {};
  const sagas = Object.fromEntries(lists.sagas.map((s) => [s, []]));
  const counts = new Map();
  for (const product of Object.keys(cardsByProduct).map(Number).sort((a, b) => a - b)) {
    for (const c of cardsByProduct[product]) {
      (c.hidden ? hidden : printings).push(compactRow(c, product, ids));
      if (c.total != null) totals[c.id] = c.total;
      if (c.saga) sagas[c.saga].push(c.id);
      if (!c.hidden) counts.set(product, (counts.get(product) ?? 0) + 1);
    }
  }
  return {
    editions: products.map((p) => [p.id, p.title, counts.get(p.id) ?? 0, p.total ?? null, p.block]),
    races: lists.races,
    rarities: lists.rarities,
    types: lists.types,
    printings,
    totals,
    sagas,
    // Solo para el gestor: la app y las webs no las muestran.
    ...(hidden.length ? { hidden } : {}),
  };
}

export function readData(root) {
  const json = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
  const cardsByProduct = Object.fromEntries(
    readdirSync(new URL('data/cartas/', root)).filter((f) => f.endsWith('.json'))
      .map((f) => [f.slice(0, -5), json(`data/cartas/${f}`)]),
  );
  return [{ products: json('data/productos.json'), lists: json('data/listas.json') }, cardsByProduct];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = new URL('../', import.meta.url);
  const data = readData(root);
  const errors = validate(...data);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  const catalog = buildCatalog(...data);
  if (!process.argv.includes('--check')) writeFileSync(new URL('catalog.json', root), JSON.stringify(catalog));
  console.log(`${catalog.editions.length} productos, ${catalog.printings.length} impresiones, ${catalog.hidden?.length ?? 0} ocultas`);
}
