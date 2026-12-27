# @life-ustc/campus-map

Private Bun workspace for rendering a campus scene. The main entry provides
camera geometry, context tiles and label placement without loading Three.js.
Pass campus groups to `campusesInFrame` and display labels to `roofName`.
Dynamically import `@life-ustc/campus-map/gpu` only for 3D. The caller owns
the canvas, model buffers, map data, UI and lifecycle.

Both exports use TypeScript source. Import shared geometry and camera types
from the main entry with `import type`. The GPU entry owns model assembly,
materials, floor sections and picking. Call `CampusRenderer.dispose()` when
the canvas leaves the page. It also releases models that finish loading late.

Run `bun test packages/campus-map` from the repository root.
