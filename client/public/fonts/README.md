# Locally served typefaces

These WOFF2 files are redistributed from the official Fontsource variable font packages through the jsDelivr npm mirror. Only Latin and Cyrillic subsets are included. The app initially loads its author combination (Golos Text, Lora, Manrope); other choices load a local stylesheet on selection. There are no Google Fonts network requests.

Packages: `@fontsource-variable/golos-text@5.3.0`, `lora@5.3.0`, `manrope@5.3.0`, `onest@5.3.1`, `montserrat@5.3.0`, `noto-sans@5.3.0`, `noto-serif@5.3.0`.

Download pattern: `https://cdn.jsdelivr.net/npm/@fontsource-variable/{family}@{version}/files/{family}-{latin|cyrillic}-wght-normal.woff2`. Lora also includes the corresponding `wght-italic.woff2` files to preserve the existing editorial typography.

The individual `*-OFL.txt` files were retrieved from the official Google Fonts upstream `https://raw.githubusercontent.com/google/fonts/main/ofl/{family-without-hyphens}/OFL.txt`. All seven families use the SIL Open Font License, version 1.1. The license notices accompany the files in this directory.

Acquired October 27, 2026. No build-time or runtime font CDN dependency.
