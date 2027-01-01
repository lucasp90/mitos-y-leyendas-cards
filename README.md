# mitos-y-leyendas-cards

Fuente de verdad de las cartas de Mitos y Leyendas (Primer Bloque y Primera Era): datos e imágenes.
La leen la app y la web de [myl-coleccion](https://github.com/lucasp90/myl-coleccion) y la Carpeta de Ramses.

| Carpeta | Qué hay | ¿Se edita? |
|---|---|---|
| `data/cartas/<producto>.json` | Las cartas de cada producto, una por línea | Sí, con el gestor o a mano |
| `data/productos.json` | Productos: id, título, bloque y total impreso | Sí |
| `data/listas.json` | Razas, rarezas, tipos y sagas | Sí |
| `webp/<producto>/<key o number>.webp` | Imágenes de 360 px | Con el gestor, o las copia el espejo |
| `catalog.json` | Formato compacto que leen la app y las webs | No: lo genera `catalogo.yml` en cada cambio de `data/` |
| `cards/` | PNG originales | No |

## Campos de una carta

`id`, `number` (impreso), `name`, `type`, `race`, `rarity`, `saga`, `cost`, `damage` (fuerza), `ability`, `flavour`. Opcionales:

- `total`: total impreso, si no es el de su producto.
- `image`: imagen de origen. Si falta, es la de api.myl.cl para ese producto y número; `""` = sin imagen.
- `key`: nombre del WebP cuando no es `number`.
- `hidden`: `true` la saca de la app y las webs sin borrarla.

El `id` une la carta con la colección, los deseados y los mazos en Supabase: **no se cambia ni se reutiliza**. Para sacar una carta, usar `hidden`.

## Comandos

```bash
node catalogo/generar.mjs            # valida data/ y genera catalog.json
node --test catalogo/tests/*.test.mjs
python3 -m unittest discover -s importar/tests
```

## Importar cartas nuevas

```bash
python3 importar/fetch_mylcl.py --refresh       # Primer Bloque desde myl.cl
python3 importar/importar.py --refresh --dry-run  # muestra lo que agregaría
python3 importar/importar.py                    # agrega a data/ solo las que faltan
```

La importación nunca cambia una carta que ya está en `data/`. Los productos que no están en las APIs se
transcriben en `importar/blog_editions.json` o, los de Primera Era, salen de `importar/fetch_fandom.py`.

## Espejo de imágenes

El workflow `Espejo de imágenes` corre cada hora y baja hasta 400 imágenes que falten, una cada 1,5 s
(`mirror/mirror.py`). Las que no existen en el origen quedan en `mirror/failed.txt` y no se reintentan. Se sirven por jsDelivr:

```
https://cdn.jsdelivr.net/gh/lucasp90/mitos-y-leyendas-cards@main/webp/<producto>/<key o number>.webp
```
