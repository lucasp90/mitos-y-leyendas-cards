// Genera catalog.json (formato compacto que leen la app y las webs) a partir de data/.
// Uso: node catalogo/generar.mjs [--check]
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const imageUrl = (product, number) => `https://api.myl.cl/static/cards/${product}/${number}.png`;

export function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
}

export function cardKey(block, name) {
  return `${block ?? ''}|${normalize(name)}`;
}

export function isUniqueAbility(ability) {
  if (!ability) return false;
  return /(^|[.!?(,\n]\s*)(carta\s+[uú]nica([^\p{L}]|$)|[uú]nica(\.|\)|$))/iu.test(ability);
}

export function isNoAbilityText(ability) {
  const s = String(ability ?? '').trim();
  return !s || s === '-' || /^(oro\s+)?sin\s+habilidad\.?$/i.test(s);
}

/** `cardsByProduct`: { [producto]: cartas de data/cartas/<producto>.json }. Devuelve los errores de los datos. */
export function validate({ products, lists, formats = [], banlists = {} }, cardsByProduct) {
  const errors = [];
  const ids = new Set();
  const known = Object.fromEntries(['races', 'rarities', 'types'].map((k) => [k, new Set(Object.values(lists[k]))]));
  const blockByProduct = new Map(products.map((p) => [p.id, p.block]));
  const productIds = new Set(products.map((p) => p.id));
  const catalogKeys = new Set();
  const blockByCardId = new Map();
  if (productIds.size !== products.length) errors.push('Hay productos con el id repetido');
  for (const product of Object.keys(cardsByProduct)) {
    if (!productIds.has(Number(product))) errors.push(`data/cartas/${product}.json no tiene producto en data/productos.json`);
  }
  for (const [product, cards] of Object.entries(cardsByProduct)) {
    const files = new Set();
    const block = blockByProduct.get(Number(product));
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
      for (const field of ['unique', 'basicGold', 'obsolete']) {
        if (c[field] != null && typeof c[field] !== 'boolean') errors.push(`${label}: ${field} tiene que ser booleano`);
      }
      // Dos cartas con imagen no pueden usar el mismo archivo webp/<producto>/<key o number>.webp.
      const file = c.key ?? c.number;
      if (c.image !== '' && !c.hidden) {
        if (files.has(file)) errors.push(`${label}: otra carta del producto ya usa la imagen ${file}.webp`);
        files.add(file);
      }
      if (!c.hidden && block && typeof c.name === 'string' && c.name.trim()) {
        catalogKeys.add(cardKey(block, c.name));
        blockByCardId.set(c.id, block);
      }
    }
  }

  const formatById = new Map();
  for (const f of formats) {
    const label = `formato ${f.id ?? '(sin id)'}`;
    if (typeof f.id !== 'string' || !f.id.trim()) errors.push(`${label}: falta id`);
    else if (formatById.has(f.id)) errors.push(`${label}: id repetido`);
    else formatById.set(f.id, f);
    if (!['PB', 'PE'].includes(f.block)) errors.push(`${label}: block "${f.block}" tiene que ser PB o PE`);
    if (!['racial-edicion', 'racial-libre'].includes(f.mode)) errors.push(`${label}: mode "${f.mode}" inválido`);
    for (const field of ['deckSize', 'defaultMaxCopies', 'minAllies']) {
      if (!Number.isInteger(f[field]) || f[field] <= 0) errors.push(`${label}: ${field} tiene que ser entero positivo`);
    }
    if (f.maxCopiesByType != null) {
      for (const [type, limit] of Object.entries(f.maxCopiesByType)) {
        if (!known.types.has(type)) errors.push(`${label}: maxCopiesByType "${type}" no está en data/listas.json`);
        if (!Number.isInteger(limit) || limit <= 0) errors.push(`${label}: maxCopiesByType["${type}"] inválido`);
      }
    }
    for (const flag of ['required', 'mustBeBasic', 'includedInDeckSize']) {
      if (typeof f.initialGold?.[flag] !== 'boolean') errors.push(`${label}: initialGold.${flag} tiene que ser booleano`);
    }
    if (!Array.isArray(f.allowedSagas) || !f.allowedSagas.length) errors.push(`${label}: falta allowedSagas`);
    else for (const s of f.allowedSagas) {
      if (!lists.sagas.includes(s)) errors.push(`${label}: saga "${s}" no está en data/listas.json`);
    }
    if (!Array.isArray(f.races) || !f.races.length) errors.push(`${label}: falta races`);
    else for (const r of f.races) {
      if (!known.races.has(r)) errors.push(`${label}: raza "${r}" no está en data/listas.json`);
    }
    if (f.mode === 'racial-edicion') {
      for (const r of f.races ?? []) {
        const saga = f.raceToSaga?.[r];
        if (!saga || !f.allowedSagas?.includes(saga)) errors.push(`${label}: falta raceToSaga válido para "${r}"`);
      }
    }
    if (!banlists[f.banlistId]) errors.push(`${label}: banlistId "${f.banlistId}" no existe en data/banlists/`);
    else if (banlists[f.banlistId].formatId !== f.id) errors.push(`${label}: banlist "${f.banlistId}" pertenece a otro formato`);
  }

  for (const [fileId, b] of Object.entries(banlists)) {
    const label = `banlist ${fileId}`;
    if (b.id !== fileId) errors.push(`${label}: id "${b.id}" no coincide con el nombre del archivo`);
    const format = formatById.get(b.formatId);
    if (!format) {
      errors.push(`${label}: formatId "${b.formatId}" no existe en data/formatos.json`);
      continue;
    }
    if (b.source !== 'oficial') errors.push(`${label}: source tiene que ser "oficial"`);
    if (typeof b.sourceUrl !== 'string' || !/^https?:\/\//.test(b.sourceUrl)) errors.push(`${label}: sourceUrl inválida`);
    if (typeof b.effectiveFrom !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.effectiveFrom)) {
      errors.push(`${label}: effectiveFrom tiene que ser YYYY-MM-DD`);
    }
    const unimported = new Set(b.unimported ?? []);
    const usedKeys = new Set();
    for (const key of unimported) {
      if (catalogKeys.has(key)) errors.push(`${label}: "${key}" ya existe en data/cartas/, quitar de unimported`);
    }
    const checkKey = (key, ctx) => {
      usedKeys.add(key);
      const expected = cardKey(format.block, key.split('|')[1] ?? '');
      if (key !== expected || !key.startsWith(`${format.block}|`)) {
        errors.push(`${label} (${ctx}): cardKey "${key}" mal formado para ${format.block}`);
      } else if (!catalogKeys.has(key) && !unimported.has(key)) {
        errors.push(`${label} (${ctx}): cardKey "${key}" no existe en data/cartas/`);
      }
    };
    const checkLimit = (limit, key, ctx) => {
      if (!Number.isInteger(limit) || limit < 0 || limit > 2) {
        errors.push(`${label} (${ctx}): límite inválido ${limit} para "${key}" (debe ser 0, 1 o 2)`);
      }
    };
    for (const [key, limit] of Object.entries(b.limits ?? {})) {
      checkKey(key, 'limits');
      checkLimit(limit, key, 'limits');
    }
    for (const [race, rules] of Object.entries(b.byRace ?? {})) {
      if (!format.races.includes(race)) errors.push(`${label}: byRace "${race}" no es raza válida de ${format.id}`);
      for (const [key, limit] of Object.entries(rules ?? {})) {
        checkKey(key, `byRace.${race}`);
        checkLimit(limit, key, `byRace.${race}`);
      }
    }
    for (const key of b.allowedExtra?.global ?? []) checkKey(key, 'allowedExtra.global');
    for (const [saga, keys] of Object.entries(b.allowedExtra?.bySaga ?? {})) {
      if (!format.allowedSagas.includes(saga)) errors.push(`${label}: allowedExtra.bySaga "${saga}" no pertenece a ${format.id}`);
      for (const key of keys ?? []) checkKey(key, `allowedExtra.bySaga.${saga}`);
    }
    for (const [race, keys] of Object.entries(b.allowedExtra?.byRace ?? {})) {
      if (!format.races.includes(race)) errors.push(`${label}: allowedExtra.byRace "${race}" no es raza válida de ${format.id}`);
      for (const key of keys ?? []) checkKey(key, `allowedExtra.byRace.${race}`);
    }
    if (b.bannedPrintings != null) {
      if (!Array.isArray(b.bannedPrintings)) errors.push(`${label}: bannedPrintings tiene que ser una lista`);
      else for (const id of b.bannedPrintings) {
        if (!Number.isInteger(id) || !blockByCardId.has(id)) errors.push(`${label}: bannedPrintings id ${id} no existe en data/cartas/`);
        else if (blockByCardId.get(id) !== format.block) errors.push(`${label}: bannedPrintings id ${id} no pertenece a ${format.block}`);
      }
    }
    for (const key of unimported) {
      if (!usedKeys.has(key)) errors.push(`${label}: "${key}" está en unimported pero no se usa en la banlist`);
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

export function buildCatalog({ products, lists, formats = [], banlists = {} }, cardsByProduct) {
  const ids = Object.fromEntries(['races', 'rarities', 'types'].map((k) => [
    k, new Map(Object.entries(lists[k]).map(([id, name]) => [name, Number(id)])),
  ]));
  const blockByProduct = new Map(products.map((p) => [p.id, p.block]));
  const abilityGoldKeys = new Set();
  for (const [product, cards] of Object.entries(cardsByProduct)) {
    const block = blockByProduct.get(Number(product));
    for (const c of cards) {
      if (!c.hidden && c.type === 'Oro' && c.basicGold !== true && c.rarity !== 'Oro Básico' && !isNoAbilityText(c.ability)) {
        abilityGoldKeys.add(cardKey(block, c.name));
      }
    }
  }
  const printings = [], hidden = [], totals = {}, unique = [], basicGolds = [], reworks = {};
  const sagas = Object.fromEntries(lists.sagas.map((s) => [s, []]));
  const counts = new Map();
  const visibleByKey = new Map();
  const normText = (s) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const reworkSig = (c) => {
    const ab = normText(c.ability);
    const damage = c.type === 'Aliado' ? (c.damage ?? '') : '';
    return ab ? `${c.cost ?? ''}|${damage}|${ab}` : null;
  };
  for (const product of Object.keys(cardsByProduct).map(Number).sort((a, b) => a - b)) {
    const block = blockByProduct.get(product);
    for (const c of cardsByProduct[product]) {
      (c.hidden ? hidden : printings).push(compactRow(c, product, ids));
      if (c.total != null) totals[c.id] = c.total;
      if (c.saga) sagas[c.saga].push(c.id);
      if (!c.hidden) {
        counts.set(product, (counts.get(product) ?? 0) + 1);
        const key = cardKey(block, c.name);
        (visibleByKey.get(key) ?? visibleByKey.set(key, []).get(key)).push(c);
        if (c.unique ?? isUniqueAbility(c.ability)) unique.push(c.id);
        const isBasic =
          c.basicGold ??
          (c.type === 'Oro' &&
            (c.rarity === 'Oro Básico' ||
              (c.rarity !== 'Reworks' && isNoAbilityText(c.ability) && !abilityGoldKeys.has(key))));
        if (isBasic) basicGolds.push(c.id);
        if (c.rarity === 'Reworks' && !c.obsolete) {
          (reworks[key] ??= []).push(c.id);
        }
      }
    }
  }
  // Incluir también reimpresiones (Legendaria, Ultra Real, Promocional, etc.) con el mismo texto/stats que el rework vigente.
  for (const [key, activeIds] of Object.entries(reworks)) {
    const all = visibleByKey.get(key) ?? [];
    const activeSet = new Set(activeIds);
    const sigs = new Set(all.filter((c) => activeSet.has(c.id)).map(reworkSig).filter(Boolean));
    if (!sigs.size) continue;
    for (const c of all) {
      if (!activeSet.has(c.id) && !c.obsolete && sigs.has(reworkSig(c))) {
        activeIds.push(c.id);
        activeSet.add(c.id);
      }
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
    unique,
    basicGolds,
    reworks,
    ...(formats.length ? { formats } : {}),
    ...(Object.keys(banlists).length ? { banlists } : {}),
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
  const formatsUrl = new URL('data/formatos.json', root);
  const formats = existsSync(formatsUrl) ? json('data/formatos.json') : [];
  const banlistsDir = new URL('data/banlists/', root);
  const banlists = existsSync(banlistsDir)
    ? Object.fromEntries(
        readdirSync(banlistsDir).filter((f) => f.endsWith('.json')).sort()
          .map((f) => [f.slice(0, -5), json(`data/banlists/${f}`)]),
      )
    : {};
  return [{ products: json('data/productos.json'), lists: json('data/listas.json'), formats, banlists }, cardsByProduct];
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
