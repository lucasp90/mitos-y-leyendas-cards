#!/usr/bin/env python3
"""Suma a data/ las cartas y productos nuevos de las fuentes externas (api.myl.cl, myl.cl, blog y fandom).

Uso: python3 importar/importar.py [--refresh] [--dry-run]

Nunca cambia ni borra lo que ya está en data/: solo agrega ids que faltan. Las ocultas cuentan como existentes.
"""
import argparse

import datos
from fuentes import build, normalize_key


def merge(current, incoming):
    """Agrega a `current` (products, lists, cards) lo que falta de `incoming`.

    Devuelve (agregadas, salteadas); salteadas son las que ya se cargaron a mano con otro id
    (mismo producto, número y nombre).
    """
    products, lists, cards = current
    new_products, new_lists, new_cards = incoming
    ids = {c["id"] for rows in cards.values() for c in rows}
    known_products = {p["id"] for p in products}
    added, skipped = [], []
    for product, rows in new_cards.items():
        mine = {(c["number"], normalize_key(c["name"])) for c in cards.get(product, [])}
        for c in rows:
            if c["id"] in ids:
                continue
            if (c["number"], normalize_key(c["name"])) in mine:
                skipped.append((product, c))
                continue
            cards.setdefault(product, []).append(c)
            added.append((product, c))
    used = {product for product, _ in added}
    products += [p for p in new_products if p["id"] in used and p["id"] not in known_products]
    for key in datos.LISTS:
        for field_value in {c.get({"races": "race", "rarities": "rarity", "types": "type"}[key]) for _, c in added} - {None}:
            if field_value not in lists[key].values():
                wanted = next(i for i, name in new_lists[key].items() if name == field_value)
                free = wanted if wanted not in lists[key] else str(max(map(int, lists[key])) + 1)
                lists[key][free] = field_value
    for _, c in added:
        if c.get("saga") and c["saga"] not in lists["sagas"]:
            lists["sagas"].append(c["saga"])
    return added, skipped


def main(refresh, dry_run):
    compact = build(refresh)
    incoming = (
        datos.to_products(compact),
        {key: {str(i): name for i, name in compact[key].items()} for key in datos.LISTS},
        datos.to_cards({**compact, **{key: {str(i): n for i, n in compact[key].items()} for key in datos.LISTS}}),
    )
    current = datos.read()
    added, skipped = merge(current, incoming)
    for title, rows in (("Nuevas", added), ("Salteadas, ya cargadas a mano", skipped)):
        if rows:
            print(f"{title}:")
            for product, c in rows:
                print(f"  {product} #{c['number']} {c['name']} ({c['id']})")
    print(f"{len(added)} cartas nuevas, {len(skipped)} salteadas")
    if added and not dry_run:
        datos.write(*current)
        print("Listo: correr `node catalogo/generar.mjs` y revisar el diff de data/.")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--refresh", action="store_true", help="ignorar la caché en importar/raw")
    ap.add_argument("--dry-run", action="store_true", help="mostrar lo que agregaría, sin escribir")
    args = ap.parse_args()
    main(args.refresh, args.dry_run)
