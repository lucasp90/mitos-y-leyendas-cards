import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildCatalog, cardKey, isNoAbilityText, isUniqueAbility, readData, validate } from '../generar.mjs';

const meta = {
  products: [{ id: 21, title: 'Dominios de Ra', block: 'PB', total: 90 }, { id: 20, title: 'Helénica', block: 'PB' }],
  lists: {
    races: { 1: 'Faraón' },
    rarities: { 0: 'Promocional', 4: 'Real', 7: 'Oro', 12: 'Reworks', 13: 'Oro Básico' },
    types: { 1: 'Aliado', 5: 'Oro' },
    sagas: ['Helénica', 'Dominios de Ra'],
  },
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

  it('calcula unique, basicGolds y reworks vigentes respetando overrides', () => {
    const c = buildCatalog(meta, {
      21: [
        { ...ramses, id: 10, name: 'Lugh', ability: 'Destierra cementerio. Carta Única.' },
        { ...ramses, id: 11, name: 'Normal', ability: 'La única forma de ganar es atacar.' },
        { ...ramses, id: 12, name: 'Oro Básico', type: 'Oro', race: null, rarity: 'Oro', ability: '' },
        { ...ramses, id: 13, name: 'Oro Inicial', type: 'Oro', race: null, rarity: 'Oro Básico', ability: 'Oro sin habilidad.' },
        { ...ramses, id: 14, name: 'Gaitas', type: 'Oro', race: null, rarity: 'Real', ability: 'Agrupa este Oro.' },
        { ...ramses, id: 15, name: 'Gaitas', type: 'Oro', race: null, rarity: 'Promocional', ability: '' },
        { ...ramses, id: 16, name: 'Tártaro', rarity: 'Reworks', ability: 'Texto viejo.', obsolete: true },
        { ...ramses, id: 17, name: 'Tártaro', rarity: 'Reworks', ability: 'Texto "nuevo".' },
        { ...ramses, id: 19, name: 'Tártaro', rarity: 'Legendaria', ability: 'Texto "nuevo""' },
        { ...ramses, id: 20, name: 'Tártaro', rarity: 'Real', ability: 'Texto original.' },
        { ...ramses, id: 21, name: 'Oro Rework', type: 'Oro', race: null, rarity: 'Reworks', ability: '' },
        { ...ramses, id: 22, name: 'Cuna', type: 'Oro', race: null, rarity: 'Reworks', cost: 2, damage: undefined, ability: 'Roba 2.' },
        { ...ramses, id: 23, name: 'Cuna', type: 'Oro', race: null, rarity: 'Real', cost: 2, damage: 0, ability: 'Roba 2' },
        { ...ramses, id: 18, name: 'Forzada', unique: true, ability: '' },
      ],
    });
    assert.deepEqual(c.unique, [10, 18]);
    assert.deepEqual(c.basicGolds, [12, 13]);
    assert.deepEqual(c.reworks, { 'PB|tartaro': [17, 19], 'PB|oro rework': [21], 'PB|cuna': [22, 23] });
  });
});

describe('reglas de texto', () => {
  it('detecta Carta Única en sus variantes y evita falsos positivos', () => {
    assert.equal(isUniqueAbility('Destierra. Carta Única.'), true);
    assert.equal(isUniqueAbility('Desterrarlas. Carta única e Indestructible.'), true);
    assert.equal(isUniqueAbility('Única. Roba 1 carta.'), true);
    assert.equal(isUniqueAbility('Descarta tu mano (unica).'), true);
    assert.equal(isUniqueAbility('Si ataca, bota 2. (imbloqueable, carta única).'), true);
    assert.equal(isUniqueAbility('La única forma de jugar.'), false);
    assert.equal(isUniqueAbility('Mientras esté en juego, todas las cartas se consideran Carta Única.'), false);
    assert.equal(isUniqueAbility(''), false);
  });

  it('reconoce textos de oro sin habilidad y arma cardKey normalizado', () => {
    assert.equal(isNoAbilityText(''), true);
    assert.equal(isNoAbilityText('-'), true);
    assert.equal(isNoAbilityText('Oro sin habilidad.'), true);
    assert.equal(isNoAbilityText('Sin habilidad'), true);
    assert.equal(isNoAbilityText('Agrupa este Oro.'), false);
    assert.equal(cardKey('PB', 'Tártaro'), 'PB|tartaro');
  });
});

describe('validate', () => {
  it('acepta datos correctos', () => assert.deepEqual(validate(meta, { 21: [ramses] }), []));

  it('marca ids repetidos, valores fuera de las listas, booleanos inválidos y nombres vacíos', () => {
    const errors = validate(meta, {
      21: [ramses],
      20: [{ ...ramses, name: ' ', race: 'Marciano', obsolete: 'si' }],
    }).join('\n');
    assert.match(errors, /id repetido/);
    assert.match(errors, /falta el nombre/);
    assert.match(errors, /race "Marciano"/);
    assert.match(errors, /obsolete tiene que ser booleano/);
  });

  it('dos cartas del producto no comparten imagen, salvo que una no tenga', () => {
    const other = { ...ramses, id: 6, name: 'Isis' };
    assert.match(validate(meta, { 21: [ramses, other] }).join(), /ya usa la imagen 001\.webp/);
    assert.deepEqual(validate(meta, { 21: [ramses, { ...other, image: '' }] }), []);
    assert.deepEqual(validate(meta, { 21: [ramses, { ...other, key: 'p6' }] }), []);
  });

  it('marca un archivo de cartas sin producto', () => assert.match(validate(meta, { 99: [] }).join(), /99\.json/));

  it('valida formatos y banlists (casos válidos y errores de integridad)', () => {
    const validFormat = {
      id: 'pb-racial-edicion',
      name: 'PB Racial Edición',
      block: 'PB',
      mode: 'racial-edicion',
      deckSize: 50,
      defaultMaxCopies: 3,
      minAllies: 16,
      initialGold: { required: true, mustBeBasic: true, includedInDeckSize: true },
      reworksReplaceOriginal: true,
      allowedSagas: ['Dominios de Ra'],
      races: ['Faraón'],
      raceToSaga: { Faraón: 'Dominios de Ra' },
      banlistId: 'pb-test',
    };
    const validBanlist = {
      id: 'pb-test',
      formatId: 'pb-racial-edicion',
      name: 'Test',
      effectiveFrom: '2026-12-03',
      source: 'oficial',
      sourceUrl: 'https://blog.myl.cl/test/',
      limits: { 'PB|ramses ii': 1 },
      bannedPrintings: [5],
      byRace: { Faraón: { 'PB|ramses ii': 0 } },
      allowedExtra: { bySaga: { 'Dominios de Ra': ['PB|ramses ii'] }, byRace: { Faraón: ['PB|ramses ii'] } },
    };
    const validMeta = { ...meta, formats: [validFormat], banlists: { 'pb-test': validBanlist } };
    assert.deepEqual(validate(validMeta, { 21: [ramses] }), []);
    const compiled = buildCatalog(validMeta, { 21: [ramses] });
    assert.equal(compiled.formats.length, 1);
    assert.equal(compiled.banlists['pb-test'].limits['PB|ramses ii'], 1);

    const brokenMeta = {
      ...meta,
      formats: [{ ...validFormat, allowedSagas: ['Inexistente'], raceToSaga: {} }],
      banlists: {
        'pb-test': {
          ...validBanlist,
          source: 'custom',
          limits: { 'PB|inexistente': 3, 'PE|ramses ii': 1 },
          bannedPrintings: [999999],
          allowedExtra: { byRace: { Marciano: ['PB|fantasma'] } },
          unimported: ['PB|ramses ii'],
        },
      },
    };
    const errors = validate(brokenMeta, { 21: [ramses] }).join('\n');
    assert.match(errors, /saga "Inexistente"/);
    assert.match(errors, /falta raceToSaga válido/);
    assert.match(errors, /source tiene que ser "oficial"/);
    assert.match(errors, /cardKey "PB\|inexistente" no existe/);
    assert.match(errors, /límite inválido 3/);
    assert.match(errors, /cardKey "PE\|ramses ii" mal formado/);
    assert.match(errors, /allowedExtra\.byRace "Marciano"/);
    assert.match(errors, /cardKey "PB\|fantasma" no existe/);
    assert.match(errors, /bannedPrintings id 999999 no existe/);
    assert.match(errors, /ya existe en data\/cartas\/, quitar de unimported/);
  });
});

it('los datos del repo son válidos', () => assert.deepEqual(validate(...readData(new URL('../../', import.meta.url))), []));
