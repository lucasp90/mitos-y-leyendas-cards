import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildCatalog, readData, validate } from '../generar.mjs';

const meta = {
  products: [{ id: 21, title: 'Dominios de Ra', block: 'PB', total: 90 }, { id: 20, title: 'Helénica', block: 'PB' }],
  lists: { races: { 1: 'Faraón' }, rarities: { 0: 'Promocional', 4: 'Real' }, types: { 1: 'Aliado' }, sagas: ['Helénica', 'Dominios de Ra'] },
};
const ramses = { id: 5, number: '001', name: 'Ramses II', type: 'Aliado', race: 'Faraón', rarity: 'Real', saga: 'Dominios de Ra', cost: 4, damage: 3, ability: 'a', flavour: 'b' };

describe('buildCatalog', () => {
  it('arma la fila compacta y completa con null lo que falta', () => {
    const c = buildCatalog(meta, { 21: [ramses, { id: 6, number: '002', name: 'Isis', image: '' }] });
    assert.deepEqual(c.printings, [
      [5, 21, '001', 'Ramses II', 4, 1, 1, 4, 3, 'a', 'b'],
      [6, 21, '002', 'Isis', null, null, null, null, null, null, null, ''],
    ]);
    assert.deepEqual(c.editions, [[21, 'Dominios de Ra', 2, 90, 'PB'], [20, 'Helénica', 0, null, 'PB']]);
    assert.deepEqual(c.sagas, { Helénica: [], 'Dominios de Ra': [5] });
    assert.equal('hidden' in c, false);
  });

  it('con key guarda siempre la imagen de origen', () => {
    const row = (extra) => buildCatalog(meta, { 21: [{ ...ramses, ...extra }] }).printings[0].slice(11);
    assert.deepEqual(row({ key: '12' }), ['https://api.myl.cl/static/cards/21/12.png', '12']);
    assert.deepEqual(row({ key: '12', image: 'https://x/y.png' }), ['https://x/y.png', '12']);
  });

  it('las ocultas salen de printings y del conteo', () => {
    const c = buildCatalog(meta, { 21: [{ ...ramses, hidden: true }] });
    assert.deepEqual(c.printings, []);
    assert.equal(c.hidden[0][0], 5);
    assert.equal(c.editions[0][2], 0);
  });
});

describe('validate', () => {
  it('acepta datos correctos', () => assert.deepEqual(validate(meta, { 21: [ramses] }), []));

  it('marca ids repetidos, valores fuera de las listas y nombres vacíos', () => {
    const errors = validate(meta, { 21: [ramses], 20: [{ ...ramses, name: ' ', race: 'Marciano' }] }).join('\n');
    assert.match(errors, /id repetido/);
    assert.match(errors, /falta el nombre/);
    assert.match(errors, /race "Marciano"/);
  });

  it('dos cartas del producto no comparten imagen, salvo que una no tenga', () => {
    const other = { ...ramses, id: 6, name: 'Isis' };
    assert.match(validate(meta, { 21: [ramses, other] }).join(), /ya usa la imagen 001\.webp/);
    assert.deepEqual(validate(meta, { 21: [ramses, { ...other, image: '' }] }), []);
    assert.deepEqual(validate(meta, { 21: [ramses, { ...other, key: 'p6' }] }), []);
  });

  it('marca un archivo de cartas sin producto', () => assert.match(validate(meta, { 99: [] }).join(), /99\.json/));
});

it('los datos del repo son válidos', () => assert.deepEqual(validate(...readData(new URL('../../', import.meta.url))), []));
