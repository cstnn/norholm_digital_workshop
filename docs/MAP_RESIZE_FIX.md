# Map resizing and geographical refresh correction

Base: `bb826ec91043edbe14f92e24f28c251172c0df4d` (main).

## Finding and correction

Static inspection confirmed the reported regression: `handleSetPrintSize` advanced the aspect reference before the effect could observe a height-only change, while its direct live reload required an explicit coverage argument. At 200 × 200 → 200 × 300 mm with geographical width retained, the requested geographical height must increase by 50%.

Size and coverage controls now update dimension state. One effect compares the selected center and exact effective geographical bounds with the last requested bounds. It rebuilds sample data locally or starts a live load when those bounds change. Small aspect changes are included. Imports and location/preset loads register their requested extent before starting, avoiding a second request from the effect. The cache uses exact bounds and coordinates instead of rounded keys.

The selected center is published when a live request starts. A resize during that request therefore targets the new selection; abort/controller checks reject superseded responses. Cached responses clear loading state. Exports are guarded while loading or whenever geographical data does not match the selection, including after stopping a pending resize.

## Resize behavior

| Action | Geographical behavior |
| --- | --- |
| Rectangle height, scale unlocked | Retain geographical width; refresh geographical height when aspect changes |
| Width or height with aspect lock | Resize the other physical axis too, within the existing 100–1000 mm limits |
| Scale locked | Adjust geographical width using the actual new physical width; preserve meters per millimeter |
| Physical resize retaining geographical bounds | Rebuild physical geometry without a map request |
| Circle or hexagon | Use width for both effective axes; planner edits keep both stored dimensions equal |
| Shape switch | Refresh only when the effective geographical bounds change |
| Sample data | Rebuild locally; no map requests |
| Fit to bed | Measure candidate panel/frame footprints using the geometry builder; retain coverage when unlocked or derive it from actual fitted width when locked |

Number fields and sliders share axis-resize logic. The scale option applies to both. Fit to bed accounts for fixed frame margins, frames reactivated below 350 mm, and tile rows/columns. Candidate measurement omits geographical feature meshes and performs no fetches. If no fit is found within the supported minimum dimensions, the action leaves dimensions unchanged and shows an explanation. The fit concerns the panel/frame footprint used by existing readiness statistics; separate stands and accessory plates retain their existing export arrangement.

The architecture remains client-only. Added packages are development/test dependencies.

## Executed validation

- `npm test`: 35 tests pass in two files.
- `npm run build`: TypeScript checking and production build pass. Vite reports a bundle-size warning.
- `git diff --check`: passes.
- Patch applicability is checked against a clean checkout of the base revision.

App tests run React in jsdom with mocked map-service responses and a mocked WebGL viewport. They cover rectangles, circles and hexagons; sample and live sources; locked/unlocked scale; aspect lock; Fit to bed; small aspect changes; exact cache reuse; coverage and shape changes; imports; request counts; pending-load resizing; stale responses; and export blocking. One test renders the actual sidebar controls to verify their callbacks.

Geometry tests run the real geometry builder and 3MF writer, unpack the generated ZIP, and compare serialized vertex bounds and millimeter units with physical geometry. These use empty geographical fixtures, flat terrain and no frame for the serialized-bounds matrix. Additional tests measure framed Fit to bed results, split tiles, and an impossible fit.

## Static verification and remaining validation

The existing picker, viewport and export paths were inspected for effective shape dimensions. The viewport rebuilds from map data and dimensions; the exporter consumes that assembly and effective dimensions. No server, deployment configuration or runtime service was added.

No interactive browser reproduction, real OpenStreetMap/elevation-service request, visual WebGL inspection, slicer inspection or physical print validation was performed. Tests do not establish live service reliability or validate every frame/accessory combination.

## Apply and review

From a clean checkout at the base revision:

```sh
git apply NORHOLM-map-resize.patch
npm ci
npm test
npm run build
```

Changes are local only. Nothing was pushed, merged or deployed.
