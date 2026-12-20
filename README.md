# mitos-y-leyendas-cards
# mitos-y-leyendas-cards
# mitos-y-leyendas-cards

## Espejo WebP del catálogo

`webp/<edición>/<número>.webp` tiene las imágenes de las cartas de **Primer Bloque (PB)** y
**Primera Era (PE)** del catálogo de [myl-coleccion](https://github.com/lucasp90/myl-coleccion) a
360 px de ancho (priorizando PB). Se sirven por jsDelivr:

```
https://cdn.jsdelivr.net/gh/lucasp90/mitos-y-leyendas-cards@main/webp/<edición>/<número>.webp
```

El workflow `Espejo de imágenes` corre cada hora y baja hasta 400 imágenes nuevas, una cada 1,5 s
(`mirror/mirror.py`). Las que no existen en el origen quedan en `mirror/failed.txt` y no se reintentan.
