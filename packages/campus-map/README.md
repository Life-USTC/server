# @life-ustc/campus-map

Private Bun workspace for rendering a campus scene. The main entry provides
camera geometry, context tiles and label placement without loading Three.js.
Pass campus groups to `campusesInFrame` and display labels to `roofName`.
Dynamically import `@life-ustc/campus-map/gpu` only for 3D. The caller owns
the canvas, model buffers, map data, UI and lifecycle.

Run `bun test packages/campus-map` from the repository root.
