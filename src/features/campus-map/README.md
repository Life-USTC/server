# Campus map

The public directory links to `/campus/map`. The optional `place`, `room`, and
`campus` parameters accept stable directory keys, room codes and campus IDs.
`/campus/map/lite` selects 2D without downloading Three.js or the models.
The browser owns camera and floor transitions. SvelteKit shallow history keeps
Back on the map until the visitor leaves the first selection.

## Map modules

- The Svelte page owns asset loading, the search dock, saved-room control,
  notifications and the lifetime of the map. Preload only the assets needed
  by every initial view. Keep nearby streets, floors and 3D models on demand.
- `engine/atlas-session.ts` joins the raw atlas with the place directory
  before indexing buildings and rooms. `atlas-types.ts` distinguishes the
  input assets, enriched features and selection state.
- `atlas-entry.ts` wires the viewer to the page. `map-controls.ts` binds
  input, `map-actions.ts` dispatches actions and `map-navigation.ts` restores
  URLs and history. Keep normalized names and room ordering local to a
  session. A new map or locale gets a new search index.
- `render-map.ts` updates the panels and passes a view state to `map.ts`.
  `map-toolbar.ts` keeps menu buttons mounted across query and data changes.
  Use `content.ts` for HTML fragments containing catalog text.
- The viewer owns the camera. Its gesture, geometry, 2D drawing, caption
  and label modules share the rendering package's coordinate types.
  Aborting the page stops requests and listeners. Destroying the viewer
  also releases the WebGL scene.

## Drawing during gestures

Dragging and zooming move the camera independently of navigation history.
During motion the viewer reuses a padded canvas at a fixed tilt. Small pans
also move the label layers together. Changing the map state or receiving new
geometry invalidates this image. At rest, redraw at display resolution and
update the picking camera before handling the next tap.

As visible campus models become ready, queue their small WebP previews at low
priority to fill newly exposed edges on the first drag. Tint each preview once
for dark mode and drop it when the theme changes. Skip this prefetch in the
overview, on indoor floors, in 2D and when the browser requests data saving.

The map follows the page language and theme. Keep translated names in the
display and search layers. Use stable place IDs, room codes, station keys
and stop names for lookups and URLs. The engine reads the document language
on mount and invalidates cached pixels when the theme changes.

## Data ownership

- The engine joins the features in `public/atlas/campuses.json` to
  `data/directory.json` by feature ID. Use the directory key for external
  links and CampusPlace. The optional tile coordinates are pixels in the
  corresponding WebP, measured from the top left. Keep them in sync when
  changing the tile framing. Models in `models/<campus>.bin` are zlib-compressed GLBs loaded as campuses enter the viewport.
- The district layer is available at startup. The first view close enough to
  show nearby streets loads `nearby.json` for the lifetime of the map. If the
  request fails, the map stays usable and can retry on a redraw after 30 seconds.
  During motion, the street layer reuses paths for one padded viewport.
- The room inventory in `rooms.json` is grouped by building and floor.
  `indoor/<building>.json` contains the corresponding projected rings and label centers
  in campus-local coordinates. Never infer floor geometry from a schedule.
  The location tests compare the room lists for every traced floor.
  The 3D cutaway and 2D hit targets share those rings. Instantiate slabs as
  they become visible, and build classroom walls and facilities on exposure.
  An untraced storey can support a higher floor as an unlabelled shell.
  During a pan or pinch, use a padded camera with the same GPU buffer size
  to keep the open floor visible. Reproject room hit areas on every frame and
  draw at full resolution when input stops. Floor transitions render live.
- Each optional `facilities` entry uses a campus-local point `p` in meters,
  a kind (`entry`, `stairs`, `lift`) and an optional orientation in radians.
  Cite supporting plans or photographs for each mapped level in
  `engine/access.ts`. Keep building-wide counts and directions in the notes
  when a source cannot locate a facility. The reference plans differ in date
  and precision. Never infer an accessible path or a currently open entrance.
- Organization addresses are explicit YoungOrganizationPlace rows. See
  [organizer imports](../../../prisma/organizers/README.md). Event and
  publication text supplies links to destinations without writing addresses.
  Place lookups and title searches filter before pagination. Each page examines up to
  40 events and 40 public publications, using the same resolver as the detail pages.
  Only matched metadata leaves the server. Unrecognized addresses remain text.
- Deploy the database migrations before updating the worker. Publication analysis
  stores place IDs and room codes for each current revision. The scheduled
  analysis job backfills older revisions and reads verified Markdown when plain
  text is missing. Results can be incomplete while the archive is being indexed.
  The importer supplies Young event locations. Address edits invalidate the
  affected event's map index in the same transaction. The ten-minute
  `event-destinations` task indexes up to 500 events per pass. Pending rows
  use address matching until indexed. Migrations grant existing runtime roles
  the same access as fresh bootstrap. Refresh both privilege allowlists with
  `prisma/roles/export-app-runtime-table-privileges.sql` and
  `prisma/roles/export-app-runtime-column-privileges.sql`. The worker only
  needs to update `mapVersion` and `mapPlaceIds` on `YoungEvent`.
  When changing the address rules, increment both `eventMapVersion` and
  `PUBLICATION_ANALYSIS_VERSION` to refresh historical links.
- The published bus release supplies the date-specific schedules. Each transit
  request checks the current release. Requests for the same release object
  reuse its encoded JSON. The map adds boarding locations and geometry from
  `services.json`. Metro exits,
  feeder paths, opening rules, AED records and venue corrections are dated
  reference data. Review their source records when updating the map.
  The lessons endpoint reads public sections by building and civil date.
  Refresh the calendar when the expiry test warns. Independently dated hours
  retain their own validity intervals.

## Assets and attribution

The scene uses OpenStreetMap contributors' data via Geofabrik (2026-12-19,
[ODbL](https://www.openstreetmap.org/copyright)), and supplementary Overture
building candidates (2026-12-16.0, Qian Shi et al.,
[CC BY 4.0](https://doi.org/10.5281/zenodo.8174931)).
The USTC virtual campus and published teaching plans are visual references.
Campus geometry, roof details, floor heights and amenities are illustrative.
Reference URLs and library notices travel with the scene in
`public/atlas/sources.json` and `public/atlas/license.json`.
