# Diseño: Formatos, banlists y validación de mazos (PB y PE)

## 1. Objetivo y alcance

Definir el modelo de datos y las reglas para validar si un mazo es legal en **Mitos y Leyendas**, acotado a:

- **Bloques:** Primer Bloque (`PB`) y Primera Era (`PE`).
- **Formatos iniciales (4, todos raciales):**
  - `pb-racial-edicion` — **PB Racial Edición**
  - `pb-racial-libre` — **PB Racial Libre**
  - `pe-racial-edicion` — **PE Racial Edición**
  - `pe-racial-libre` — **PE Racial Libre**
- **Banlists:** solo oficiales, mantenidas como datos en este repo (`data/`).
- **Estructura del mazo:** exactamente **50 cartas**, incluyendo **1 Oro Inicial sin habilidad**, mínimo **16 Aliados** de la raza elegida. **Sin sideboard**.
- **Reworks:** si una carta tiene rework, **el rework vigente es la única versión legal** y deja obsoletas a las versiones anteriores.
- **Compatibilidad:** un mazo sin formato asignado sigue funcionando como lista libre, sin validación.

---

## 2. Modelo conceptual

```mermaid
erDiagram
  FORMAT ||--o| BANLIST : "usa vigente"
  FORMAT }o--o{ PRODUCT : "habilita pool"
  FORMAT }o--o{ SAGA : "en Racial Edicion"
  BANLIST ||--o{ BAN_RULE : "limites y extras"
  BAN_RULE }o--|| CARD : "por cardKey"
  CARD ||--o{ PRINTING : "reimpresiones / reworks"
  DECK }o--o| FORMAT : "format_id"
  DECK ||--o{ DECK_CARD : "50 copias"
  DECK_CARD }o--|| PRINTING : "printing_id"
```

### Separación de responsabilidades

| Concepto | Qué representa | Dónde vive |
|---|---|---|
| **Carta lógica (`Card`)** | La carta a efectos de reglas y banlist, independiente de la reimpresión (ej. todas las impresiones de *Red de Plata* en PB). | Derivada de `data/` en `catalogo/generar.mjs` |
| **Impresión (`Printing`)** | Una edición/producto concreto (`id`). Es lo que guardan la colección y los mazos en `myl-coleccion`. | `data/cartas/<producto>.json` |
| **Formato (`Format`)** | Reglas estructurales de armado, pool base (bloque, sagas, productos) y restricciones raciales. | `data/formatos.json` |
| **Banlist (`Banlist`)** | Lista oficial versionada para un formato: límites por carta (`0`, `1`, `2`), overrides por raza y cartas extra habilitadas (en Racial Edición). | `data/banlists/<id>.json` |
| **Mazo (`Deck`)** | Lista de impresiones del usuario + formato elegido, raza y qué impresión es el Oro Inicial. | Supabase en `myl-coleccion` (`decks`, `deck_cards`) |
| **Validador (`validateDeck`)** | Función pura que cruza `Deck + Format + Banlist + Catalog` y devuelve errores por carta y globales. | Consumido por `myl-coleccion` (app y web) |

---

## 3. Identidad de carta, atributos de regla y Reworks

Una banlist no puede apuntar a `printing_id`, porque una carta tiene múltiples reimpresiones. Tampoco alcanza con el nombre solo, porque el mismo nombre existe en `PB` y `PE` con textos distintos.

- **Clave de carta (`cardKey`):** `block + "|" + nombreNormalizado`.
  - *Excepción detectada en los datos:* hay homónimos dentro del mismo bloque en distintas sagas (ej. *Taliesin* `Faerie` en Espada Sagrada vs *Taliesin* `Defensor` en Hijos de Daana). Para esos casos se puede desambiguar por saga o `cardId` explícito.
- **Atributos necesarios por carta/impresión para validar:**
  - `unique: boolean` — si es **Carta Única** (máx. 1 copia por regla base).
  - `basicGold: boolean` — si es **Oro sin habilidad** (sin límite de copias por nombre y habilitado como Oro Inicial).
  - `races: string[]` — lista de razas (normalizando multi-raza como `Campeón / Samurái` → `["Campeón", "Samurái"]`).
  - `playable: boolean` — `false` para `Ficha` u otras cartas no jugables.
  - `isRework: boolean` — `rarity === "Reworks"`.

### Regla de Reworks (versión vigente vs. obsoleta)

Por defecto, si una carta (`cardKey`) tiene al menos una impresión con `rarity === "Reworks"`:

1. **Solo el rework vigente es legal:** las impresiones anteriores (no rework) quedan **obsoletas**. Si un mazo incluye una impresión anterior, el validador marca `OBSOLETE_PRINTING` indicando la impresión rework vigente.
2. **Los atributos del rework mandan:** la condición de `unique`, el `cost`, la `race` y la habilidad que rigen para el mazo son los del rework (ej. *Nacimiento de Pegaso* pasa a ser `Única` con su rework; *Homunculus* baja de coste 4 a 1).
3. **Múltiples reworks de la misma carta:** en `data/` hay **39 cartas** de PB con más de una impresión `Reworks` (algunas con re-reworks de distinto coste, como *Tártaro* coste 4 → 3 o *Minotauro de Creta* coste 3 → 2). Todas las impresiones con el texto/stats del rework más reciente son equivalentes y legales; las de un rework previo quedan obsoletas. Se resuelve ordenando productos por fecha de salida (o marcando el rework vigente explícitamente).
4. **Impacto en colección (`deckStatus` en `myl-coleccion`):** cuando una carta tiene rework vigente, las copias de versiones anteriores no deberían contar como válidas para cubrir una carta rework en un mazo con formato.

---

## 4. Reglas de los 4 formatos

### Reglas comunes a los 4 formatos

1. **Tamaño exacto:** la suma de cantidades en el mazo debe ser **50**.
2. **Bloque:** todas las cartas deben pertenecer al bloque del formato (`PB` o `PE`).
3. **Jugables y Reworks:** no se permiten `Ficha`, impresiones fuera del pool del formato, ni versiones obsoletas de cartas que tienen rework.
4. **Oro Inicial:**
   - Debe haber exactamente **1 Oro Inicial** marcado, y esa impresión debe estar incluida en las 50 cartas del mazo.
   - Debe ser `type === "Oro"` y `basicGold === true` (sin habilidad).
5. **Regla racial (obligatoria en los 4 formatos):**
   - El mazo declara una raza válida para el formato.
   - Todos los Aliados del mazo deben contener esa raza (multi-raza cuenta para cualquiera de sus componentes; `Sin Raza` no es legal).
   - Mínimo **16 Aliados** de esa raza.
6. **Límite de copias por carta lógica (`cardKey`):**
   - Si `basicGold === true`: **sin límite** de copias (incluso con el mismo nombre).
   - Si no es Oro sin habilidad:
     - Límite base = `1` si `unique === true`, si no `3`.
     - Si la banlist tiene límite para `cardKey` (primero `byRace[deck.race]`, luego `limits` general): `límite = min(límiteBase, límiteBanlist)`.
     - Si `límite === 0`, la carta está **prohibida**.

### Diferencia entre Racial Edición y Racial Libre

| Aspecto | Racial Edición (`pb-racial-edicion`, `pe-racial-edicion`) | Racial Libre (`pb-racial-libre`, `pe-racial-libre`) |
|---|---|---|
| **Pool base** | Solo cartas de la **saga (edición)** a la que pertenece la raza elegida + Oros sin habilidad del bloque. | Todas las cartas del bloque (`PB` o `PE`) cuyos productos no estén excluidos. |
| **Cartas extra habilitadas** | Definidas explícitamente en la banlist (`allowedExtra`, global o por saga/raza) para cubrir excepciones oficiales de la empresa (promos, toolkits, cartas puntuales de otra saga/Halloween, etc.). | No hace falta (el bloque entero ya entra, salvo lo baneado en `limits`). |
| **Regla racial** | Raza obligatoria, ligada a su saga. Mín. 16 Aliados. | Raza obligatoria, cualquier raza oficial del bloque. Mín. 16 Aliados. |

#### Relación Saga → Razas en PB Racial Edición

| Saga | Razas habilitadas |
|---|---|
| Espada Sagrada | Caballero, Dragón, Faerie |
| Helénica | Héroe, Olímpico, Titán |
| Hijos de Daana | Defensor, Desafiante, Sombra |
| Dominios de Ra | Eterno, Faraón, Sacerdote |

*(En PE Racial Edición se define la tabla equivalente de saga → razas oficiales de Primera Era.)*

---

## 5. Esquema de datos propuesto

### 5.1. `data/formatos.json`

```json
[
  {
    "id": "pb-racial-edicion",
    "name": "PB Racial Edición",
    "block": "PB",
    "deckSize": 50,
    "defaultMaxCopies": 3,
    "initialGold": { "required": true, "mustBeBasic": true },
    "racial": {
      "required": true,
      "minAllies": 16,
      "allowNoRaceAllies": false,
      "editionLocked": true,
      "racesBySaga": {
        "Espada Sagrada": ["Caballero", "Dragón", "Faerie"],
        "Helénica": ["Héroe", "Olímpico", "Titán"],
        "Hijos de Daana": ["Defensor", "Desafiante", "Sombra"],
        "Dominios de Ra": ["Eterno", "Faraón", "Sacerdote"]
      }
    },
    "pool": {
      "excludeProducts": [],
      "reworkSupersedesOriginal": true
    },
    "banlistId": "pb-racial-edicion-oficial"
  },
  {
    "id": "pb-racial-libre",
    "name": "PB Racial Libre",
    "block": "PB",
    "deckSize": 50,
    "defaultMaxCopies": 3,
    "initialGold": { "required": true, "mustBeBasic": true },
    "racial": {
      "required": true,
      "minAllies": 16,
      "allowNoRaceAllies": false,
      "editionLocked": false,
      "races": [
        "Caballero", "Dragón", "Faerie",
        "Héroe", "Olímpico", "Titán",
        "Defensor", "Desafiante", "Sombra",
        "Eterno", "Faraón", "Sacerdote"
      ]
    },
    "pool": {
      "excludeProducts": [],
      "reworkSupersedesOriginal": true
    },
    "banlistId": "pb-racial-libre-oficial"
  }
]
```

*(Los otros dos formatos, `pe-racial-edicion` y `pe-racial-libre`, siguen exactamente el mismo esquema con `"block": "PE"`.)*

### 5.2. `data/banlists/<banlistId>.json`

```json
{
  "id": "pb-racial-edicion-oficial",
  "formatId": "pb-racial-edicion",
  "name": "Banlist Oficial PB Racial Edición",
  "effectiveFrom": "2026-01-01",
  "source": "oficial",
  "sourceUrl": "https://blog.myl.cl/...",
  "limits": {
    "PB|red de plata": 1,
    "PB|dragon dorado": 0
  },
  "byRace": {
    "Caballero": {
      "PB|fe sin limite": 1
    }
  },
  "allowedExtra": {
    "global": [
      "PB|oro inicial especial"
    ],
    "bySaga": {
      "Espada Sagrada": [
        "PB|carta autorizada en espada sagrada"
      ]
    },
    "byRace": {
      "Sombra": [
        "PB|carta autorizada en sombra"
      ]
    }
  }
}
```

- Al compilar `catalog.json` en `catalogo/generar.mjs`, `validate()` verifica que **todas las claves de `limits`, `byRace` y `allowedExtra` existan en `data/cartas/`** (así un typo rompe el CI y nunca llega roto a los consumidores).
- `formats` y `banlists` se incluyen dentro de `catalog.json` (son pocos KB), reutilizando el mismo mecanismo de descarga y caché por ETag en app y web.

### 5.3. Cambios mínimos en los consumidores (`myl-coleccion`)

En la tabla `public.decks` de Supabase, 3 columnas opcionales:

```sql
alter table public.decks
  add column if not exists format_id text,
  add column if not exists race text,
  add column if not exists initial_gold_printing_id integer;
```

- `format_id is null`: el mazo no tiene formato (comportamiento actual).
- `initial_gold_printing_id`: apunta a una impresión ya presente en `deck_cards` para ese mazo, de modo que el Oro Inicial cuenta naturalmente dentro de las 50 cartas.

### 5.4. Contrato del validador (función pura)

```ts
export type ViolationCode =
  | 'DECK_SIZE'
  | 'WRONG_BLOCK'
  | 'UNPLAYABLE_CARD'
  | 'OUT_OF_POOL'
  | 'OBSOLETE_PRINTING'
  | 'MISSING_INITIAL_GOLD'
  | 'INVALID_INITIAL_GOLD'
  | 'MISSING_RACE'
  | 'INVALID_RACE'
  | 'WRONG_ALLY_RACE'
  | 'MIN_ALLIES'
  | 'BANNED_CARD'
  | 'MAX_COPIES';

export type Violation = {
  code: ViolationCode;
  message: string;
  cardKey?: string;
  printingIds?: number[];
  /** Para OBSOLETE_PRINTING: impresiones rework vigentes que reemplazan a la obsoleta. */
  replacementPrintingIds?: number[];
};

export type DeckValidation = {
  legal: boolean;
  errors: Violation[];
};
```

La misma lógica sirve para:
1. Mostrar estado **Legal / No legal** y marcar cada carta con problema en la vista del mazo (app y web), incluyendo acción rápida de "cambiar a rework vigente" ante `OBSOLETE_PRINTING`.
2. Filtrar el buscador de cartas al agregar a un mazo ("mostrar solo cartas legales para este formato y raza").

---

## 6. Hallazgos en `data/` que hay que resolver antes de implementar

Al inspeccionar `catalog.json` aparecieron 5 brechas reales en los datos:

1. **Oros sin habilidad (`basicGold`):** solo 1 impresión tiene `rarity: "Oro Básico"`, pero hay **172 impresiones** de `type: "Oro"` con `ability` vacío repartidas en varias rarezas (`Oro`, `Real`, `Promocional`, `Mega Real`, etc.).
   - *Solución:* derivar `basicGold = true` en `catalogo/generar.mjs` cuando `type === "Oro"` y `ability` está vacío, con revisión puntual de excepciones.
2. **Cartas Únicas (`unique`):** hoy solo están en texto libre dentro de `ability` (509 impresiones: `"Carta Única"` en 349, `"Única."` en 160).
   - *Solución:* derivar `unique: boolean` en `catalogo/generar.mjs` con soporte para overrides manuales.
3. **Múltiples reworks por carta (39 casos en PB):** hay 242 cartas de PB con rework y 39 tienen más de una impresión `Reworks`; en algunos casos con stats distintos entre sí (ej. *Tártaro* coste 4 en Helénica Aniversario vs coste 3 en LootBox PB 2024; *Minotauro de Creta* coste 3 vs 2).
   - *Solución:* definir orden cronológico de productos (o marca explícita de rework vigente) para saber qué rework rige cuando una carta fue re-reworkeada.
4. **Aliados de PE sin raza:** hay **333 impresiones** de Aliados en `PE` con `race: null` (`PE - Leyendas PE`: 151, `El Reto`: 104, `Cofradía`: 45, `PE - Leyendas PE 2022`: 18, `Mundo Gótico`: 16).
   - *Solución:* completar esas razas en `data/cartas/` (muchas ya existen con raza en `Leyendas PE 4.0` o `LPE 2023`, así que se pueden cruzar por nombre y revisar las restantes).
5. **Mismo `(block, nombre)` con distinta raza (183 casos) o tipo (55 casos):** mezcla datos sucios de `api.myl.cl` (ej. *Sir Bedivere* `Dragón` en 1 impresión vs `Caballero` en 5) y homónimos reales (ej. *Taliesin* `Faerie` vs `Defensor`).
   - *Solución:* corregir los errores de `api.myl.cl` en `data/cartas/` y desambiguar los pocos homónimos reales.

---

## 7. Próximos pasos

1. **Saneamiento de catálogo en `data/` y `catalogo/generar.mjs`:** exponer `basicGold`, `unique` y rework vigente en `catalog.json`, completar razas faltantes en PE y limpiar errores de raza/tipo.
2. **Cargar formatos y banlists oficiales** (`data/formatos.json` + `data/banlists/*.json`) con validación de integridad en `catalogo/generar.mjs` y tests unitarios.
3. **Validación y UI en `myl-coleccion`:** migración de `decks` (`format_id`, `race`, `initial_gold_printing_id`), función `validateDeck` con tests unitarios y soporte en app + web.
