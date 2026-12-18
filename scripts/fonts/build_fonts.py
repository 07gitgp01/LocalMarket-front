#!/usr/bin/env python3
"""Génère les polices allégées de src/styles/fonts (premier chargement < 250 Ko, cahier des charges).

1. Material Icons (126 Ko complète) : ne garde que les icônes citées dans src/app. Toute chaîne du
   code qui est un nom d'icône (« search », 'check_circle'…) est conservée : la liste est un peu trop
   large, jamais trop courte, y compris pour les icônes choisies dynamiquement.
2. Inter variable (47 Ko) : graisses 400 à 700 seulement, caractères du français et de la typographie
   courante (« », €, espace fine insécable des montants…).

Usage (depuis la racine du dépôt, après `npm ci`) :
    pip install fonttools brotli
    python3 scripts/fonts/build_fonts.py

Écrit material-icons-subset.woff2, material-icons-subset.txt (icônes gardées) et inter-latin-400-700.woff2.
`npm run icons:check` (CI) vérifie que toute icône du code est dans le sous-ensemble.
"""
from __future__ import annotations

import re
import string
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "node_modules" / "material-icons" / "iconfont" / "material-icons.woff2"
INTER = ROOT / "node_modules" / "@fontsource-variable" / "inter" / "files" / "inter-latin-wght-normal.woff2"
# Latin de base + Latin-1 (accents français), œ, guillemets, tirets, points de suspension, €, flèches,
# espaces fine et fine insécable (séparateur de milliers de Intl en français : « 12 500 F CFA »).
INTER_UNICODES = (
    "U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+2009,U+2013-2014,U+2018-201A,"
    "U+201C-201E,U+2022,U+2026,U+202F,U+2039-203A,U+20AC,U+2122,U+2190-2193,U+2212,U+2264-2265"
)
CODEPOINTS = ROOT / "node_modules" / "material-icons" / "css" / "_codepoints.scss"
OUT_DIR = ROOT / "src" / "styles" / "fonts"
TOKEN = re.compile(r"\b[a-z0-9][a-z0-9_]*\b")


def ligatures(font: TTFont) -> dict[str, str]:
    """Nom d'icône -> glyphe, d'après la table GSUB (ligatures « search » -> glyphe loupe)."""
    char_of = {glyph: chr(cp) for cp, glyph in font.getBestCmap().items()}
    names: dict[str, str] = {}
    for lookup in font["GSUB"].table.LookupList.Lookup:
        for table in lookup.SubTable:
            table = getattr(table, "ExtSubTable", table)
            for first, ligs in getattr(table, "ligatures", {}).items():
                for lig in ligs:
                    name = char_of.get(first, "") + "".join(char_of.get(c, "") for c in lig.Component)
                    names[name] = lig.LigGlyph
    return names


def used_tokens() -> set[str]:
    tokens: set[str] = set()
    for path in (ROOT / "src" / "app").rglob("*"):
        if path.suffix in {".ts", ".html"} and not path.name.endswith(".spec.ts"):
            tokens.update(TOKEN.findall(path.read_text(encoding="utf-8")))
    return tokens


def build_inter() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["kern", "liga", "calt", "ccmp", "locl", "mark", "mkmk", "tnum", "case"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=subset.parse_unicodes(INTER_UNICODES))
    font = TTFont(INTER)
    subsetter.subset(font)
    font = instancer.instantiateVariableFont(font, {"wght": (400, 700)})
    out = OUT_DIR / "inter-latin-400-700.woff2"
    font.flavor = "woff2"
    font.save(out)
    print(f"Inter 400-700 : {out.stat().st_size / 1024:.1f} Ko -> {out.relative_to(ROOT)}")


def main() -> int:
    build_inter()
    font = TTFont(SOURCE)
    names = ligatures(font)
    tokens = used_tokens()
    kept = sorted(t for t in tokens if t in names)
    # Noms connus de material-icons mais sans glyphe dans la police « regular » (ex. « copy ») :
    # notés pour que la vérification de CI ne les réclame pas.
    catalog = set(re.findall(r'^\s*"([a-z0-9_]+)":', CODEPOINTS.read_text(encoding="utf-8"), re.M))
    absent = sorted((tokens & catalog) - set(names))

    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["rlig", "liga"]
    options.layout_closure = False  # sinon toutes les ligatures (toutes les lettres) sont gardées
    options.name_IDs = ["*"]
    options.notdef_outline = True
    subsetter = subset.Subsetter(options)
    letters = string.ascii_lowercase + string.digits + "_"
    subsetter.populate(glyphs=[names[n] for n in kept], text=letters)
    subsetter.subset(font)

    out = OUT_DIR / "material-icons-subset.woff2"
    font.flavor = "woff2"
    font.save(out)
    header = "# Généré par scripts/fonts/build_fonts.py. Hors police (ignorés) : " + " ".join(absent)
    (OUT_DIR / "material-icons-subset.txt").write_text("\n".join([header, *kept]) + "\n", encoding="utf-8")
    print(f"{len(kept)} icônes, {out.stat().st_size / 1024:.1f} Ko -> {out.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
