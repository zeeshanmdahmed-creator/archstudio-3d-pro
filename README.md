# ArchStudio 3D Pro

2D AutoCAD-like plan drawing + multi-storey 3D + walkthrough + sun/Vastu + live BOQ + GLB/SVG/DXF/JSON export.

- Gemini Parts 1-4 integrated exact (Part 1 shell in `index.html`; Parts 2+3+4 concatenated in `js/app.js`; exact Part 3 / Part 4 sources also kept in `js/part3.js` / `js/part4.js`).
- Fixes kept: feet-inches default (toggle m/ft), autosave to localStorage with restore on load, catalog thumbnails pulled back (uncropped), editable placeholder BOQ rates (INR, not real/client rates).
- BOQ is estimate only, not structural sign-off.
- Live: https://zeeshanmdahmed-creator.github.io/archstudio-3d-pro/

- Preset: **Medchal G+2** button (top toolbar, next to Duplex) loads `loadMedchalPreset()` — 30'-2" x 48'-6" footprint, road-down/north-down, GF parking+guard+borewell+west core (stair + 4'x4' lift), 1F rental 1BHK+2BHK with separate toilets (kitchens SE/E, masters SW, pooja NE), 2F duplex upper 2BHK+pooja+internal stair+balcony. Opens on 1F, feet-inches, autosaves. Concept only — not client-final, not sanctioned, not for construction.
