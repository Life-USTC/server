## Assets and attribution

The scene uses OpenStreetMap contributors' data via Geofabrik (2026-12-19,
[ODbL](https://www.openstreetmap.org/copyright)), and supplementary Overture
building candidates (2026-12-16.0, Qian Shi et al.,
[CC BY 4.0](https://doi.org/10.5281/zenodo.8174931)).
The USTC virtual campus and published teaching plans are visual references.
Campus geometry, roof details, floor heights and amenities are illustrative.
Reference URLs and library notices travel with the scene in
`public/atlas/sources.json` and `public/atlas/license.json`.

The Git revision pins the scene and its companion indexes under
`src/features/campus-map/data`. Update both together. Directory IDs point to
features in campuses.json. The optional tile coordinates use pixels from the
upper-left corner of each campus WebP. Models in `models/<campus>.bin` are
zlib-compressed GLBs. Each `indoor/<building>.json` holds one building’s floors.
The room inventory and projected floor rings share building and floor IDs.
Run `bun test src/features/campus-map/data` after changing floor geometry.
