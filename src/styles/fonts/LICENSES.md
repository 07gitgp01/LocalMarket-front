# Polices auto-hébergées

Servies par LocalMarket (aucune requête vers Google Fonts) : sous-ensemble latin, qui couvre le français.

| Fichier | Police | Licence | Source |
|---|---|---|---|
| `inter-latin-400-700.woff2` | Inter variable, graisses 400 à 700, caractères du français | SIL Open Font License 1.1 | `@fontsource-variable/inter` 5.3.2 |
| `poppins-latin-700.woff2` | Poppins 700 (sert aussi 500 et 600) | SIL Open Font License 1.1 | `@fontsource/poppins` 5.3.1 |
| `material-icons-subset.woff2` | Material Icons, réduite aux icônes du code | Apache License 2.0 | `material-icons` 1.13.14 |

Inter et le sous-ensemble Material Icons se régénèrent avec `python3 scripts/fonts/build_fonts.py`
(à relancer après l'ajout d'une icône ; `npm run icons:check` le signale en CI).
