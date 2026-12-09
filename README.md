# NORHOLM Digital Workshop

One static React/Vite frontend with three independent design tools. No application server or account is required.

## Modules

- `src/tools/map`: Map Create terrain tool. Its MapLibre location picker displays OpenStreetMap raster tiles with attribution; clicking the map or dragging the pin selects an area, and **Use this area** fetches live OSM geometry. Geocoding, map tiles, and elevation tiles are fetched directly by the browser from third-party services. Live map data requires internet and provider CORS availability. Print planning covers A1/P2S safe-bed fit, scale, and 1–4 filament palette proposals. Click a model layer to edit its shared color; settings are searchable and advanced terrain/print controls are disclosed.
- `src/tools/relief`: ChromaLayer image relief tool, including its dedicated processing worker and 3MF exporters.
- `src/tools/panels`: modular wall-panel systems, geometry worker, project storage, and exporters.
- `src/Studio.tsx` and `src/studio.css`: shared navigation, visual shell, and unified right-side configuration layout. Tool modules remain independent.

## Build

Use Node.js with npm:

```sh
npm install
npm run build
npm run dev
```

The production artifact is `dist/`. The GitHub Actions workflow builds and deploys `dist/` to GitHub Pages under `/norholm_digital_workshop/`. The app uses hash navigation (`#map`, `#relief`, `#panels`) so direct tool links work on static hosting.

## Migration and verification

Original source is preserved in `../sources`. Map configuration and panel projects use their original localStorage keys. Browser storage is tied to the site origin, so projects saved under an old origin are not automatically transferred; use the original tool's JSON export/import where available.

Before publishing, verify: all three tool routes; map click and draggable pin; address lookup and terrain fetch; palette and 3MF colors; image upload and relief worker; wall-panel system selection and geometry worker; tool-specific configuration controls; model exports and downloaded 3MF contents; narrow-screen layout. A successful build alone does not establish printability or prove third-party map availability. OpenStreetMap's public raster tiles are intended for modest interactive use; for significant traffic, move to a tile provider with suitable terms while retaining the browser-only application architecture.
