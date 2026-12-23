# Life Journey

A geography-first personal photo atlas. Plain HTML, CSS and JavaScript on GitHub Pages; no application backend.

## Data contract (schema version 1)
- `data/index.json`: lists relative JSON record paths. The index has no photo metadata.
- `data/memories/<date>--<id>.json`: one independent JSON document per memory, a valid WGS84 GeoJSON Point Feature, with coordinates in [longitude, latitude] order.
- `assets/photos/<date>--<id>.webp`: display-optimized image or video poster, separate from the record.
- `assets/videos/<date>--<id>.mp4`: optional browser-compatible H.264/AAC video (same date-first stem as JSON and poster).
- `memory-store.js`: loads and validates records, assembles a FeatureCollection at runtime. Redesign the layout independently.

Each record has an immutable unique ID, title, place, photo path, alt text, note, coordinate source and accuracy; capture date (ISO YYYY-MM-DD, or YYYY with year precision), optional local time and time zone or offset, and precision; optional terrain elevation in metres, source and vertical datum; optional preferred view (zoom, pitch, bearing, exaggeration). Unknown values are null, never invented. Video memories retain the required `photo` poster path and include optional `properties.media`: `{"type":"video","src":"assets/videos/<date>--<id>.mp4","durationSeconds":19.276}`. Existing photo records are unchanged. Videos play on demand in the memory viewer with native controls, and the soundtrack pauses while the viewer is open. The Add Memory editor currently exports photos only; add videos via a PR with poster, MP4, JSON and index. The view is presentation metadata, not a measurement of the terrain. Geometry remains the authoritative location.

## Date-first filenames
The capture date in the record is authoritative. Use YYYY-MM-DD--<stable-id> for both the image and JSON; if only the year is known, use YYYY--<stable-id> with capture precision "year"; if the date is unknown, use undated--<stable-id>. For legacy IDs that already end in the exact YYYYMMDD date, the redundant date suffix is removed from the filename only. The actual record ID never changes, so share links remain valid. Example: `2024-10-06--mount-agung.webp` / `2024-10-06--mount-agung.json`. Unknown date: `undated--pelawangan`. Do not substitute upload dates for missing capture dates.

The Add Memory page automatically generates the filenames using the shared `MemoryStore.expectedPaths(record)` function. When creating a memory manually or through an AI assistant, use the same function. If a corrected date changes the expected name, rename the photo and record, update the JSON photo path and the index together in one PR. Use a unique ID; collisions are rejected.

Validate the catalog before committing: `node scripts/check-catalog.cjs`. Check map extent and point-layer rules with `node scripts/check-map.cjs`. This checks naming, matching photos, duplicate IDs, index paths, and unindexed files.

## Add or edit a memory
1. Open Add memory from the atlas. Drop/select a photo, review extracted GPS and capture date, or click the terrain/enter coordinates.
2. Enter title, ID and any notes. Review the coordinates for public sharing.
3. Prepare files. The browser re-encodes the image as WebP (max 1600 px), without copying EXIF. Download the matching date-first photo, record and updated index.
4. Commit the image into assets/photos/, the record into data/memories/, and replace data/index.json together in a branch/PR. For multiple additions, use the latest index each time or merge their paths before committing.
5. To update an existing record, edit its JSON or replace its image while preserving the ID. The editor currently exports new records only.

The catalog and photos are public in GitHub; website visitors never need to authenticate. Do not commit private photos, exact sensitive locations, credentials or unreviewed metadata. No files are uploaded by the editor; publishing requires authenticated GitHub access.

## Map extent
The Chronicle gallery is the homepage on mobile and desktop. Selecting a memory opens the map and its detail, while the Map tab and Explore map button open the geographic overview. The map loads only when requested. Use Chronicle to return to the photo list; shared direct memory links still open the corresponding map location.

The map overview opens at the bounding box of every catalog point with a 50 km geographic buffer (spherical Earth, WGS84 coordinates), plus viewport-dependent screen padding. Fit all memories recomputes this extent from the loaded catalog, including single-point catalogs, and returns to a north-up overview; terrain remains enabled unless 2D is selected. The camera conservatively uses world-width bounds if the buffered extent crosses the antimeridian, and clamps latitude to Web Mercator limits. A direct `?memory=<id>` link or selection retains the memory's preferred local 3D view. Every memory uses a single terrain-projected, viewport-aligned DOM marker at all zoom levels, with its point anchored at the coordinate and thumbnail attached directly above it at zoom 11 and closer. This avoids a separate circle/thumbnail projection mismatch. Nearby points may overlap at wide scales. Clicking a memory in 3D flies to its coordinate and automatically orbits around it at 10 degrees per second. Wheel, +/- controls, double-click and zoom keys animate zoom and orbit bearing together without disabling rotation; native pinch zoom resumes the enabled orbit automatically after the gesture. Manual pan or bearing/pitch changes, Pause rotation, switching to 2D, or Fit all memories stop rotation. Users with reduced-motion preferences do not automatically orbit; the Rotate button is available for explicit activation. When a new JSON record is added to the index, its coordinates automatically contribute to the default extent; no hard-coded map bounds are needed.

## Full-screen atlas
The Map view is a viewport-filling canvas on both phone and desktop. A single hamburger button opens navigation and map commands over the terrain; Settings contains terrain mode, rotation, elevation exaggeration and soundtrack volume. The floating memory card updates from the same JSON-selected memory as the markers and Journey playback. Tap the image to open its full photo or video; use the arrows to browse memories in the visible map extent (in Chronicle order), Locate to fly to the selected point, Info for full metadata, and minus/plus to collapse or expand the card. After panning or zooming, the preview keeps the current memory if its point remains on screen; otherwise it selects the visible point closest to screen center. With no visible points, it shows an empty state instead of an unrelated photo. Journey playback and active automatic rotation keep control of their selected memories. The Chronicle remains the landing page. The overview and local camera reserve screen space for the floating card and controls while keeping the 50 km geographic buffer on overview bounds. Map attribution remains available via its compact control. Check the overlay logic with `node scripts/check-atlas.cjs`.

## Journey playback
On the Map tab, select **Journey** to play dated memory points from oldest to newest. A cyan light moves along white dashed schematic arches, pauses at each memory, and updates its photograph and stored date. Pause, Resume, Replay and Close control the animation; selecting another memory, fitting the map/footprint, switching 2D/3D or returning to Chronicle exits playback. The camera starts at the catalog overview and can be zoomed/panned during playback. Reduced-motion preferences replace the animated movement with discrete jumps.

The sequence is regenerated from the loaded JSON catalog on each playback; add or correct a memory in the index and it will appear in its date order on the next page load. Ordering uses the recorded year or calendar date and available local time, with stable ID tie-breaking; within a year, year-only memories appear before exact dates in playback as a display convention, not a verified order. Equal dates without reliable time do not establish actual order. Undated memories remain visible on the map but are not sequenced. Regional footprints are excluded because they do not encode individual dated visits. Paths are schematic quadratic Bézier arches in Web Mercator, with proportional curvature and antimeridian splitting. The moving light follows the same curve and playback fits the full arches as well as the catalog points. They are not observed travel routes, speeds or continuous GPS trajectories. Each link runs for 2.2 seconds regardless of travel distance or elapsed real time.

## Regional footprints
Footprints are independent of the memory catalog. The hamburger menu uses a three-column grid of icon-only buttons (with accessible names and tooltips) for Chronicle, Map, Add memory, music, Share, Fit all, Journey, Footprints and Settings. Open Settings for 2D/3D terrain, automatic rotation, terrain height and music volume. Menus dismiss when tapping outside or pressing Escape. On the Map tab, open **Footprints** to show, hide, or fit each regional layer independently. Multiple layers can remain visible. Fit all still uses the memory catalog and its 50 km buffer, and photo markers stay on top of the overlays. Share a specific footprint with `?view=map&footprint=sumatra`, `?view=map&footprint=bangka`, `?view=map&footprint=belitung`, `?view=map&footprint=gorontalo`, `?view=map&footprint=bolaang-mongondow`, or `?view=map&footprint=malang`.

| Region | Date range | GeoJSON | Screenshot photo count | Grid hex radius |
|---|---|---|---:|---:|
| Sumatra | Dec 2020–Apr 2023 | `sumatra-2020-2023.geojson` | 1,171 | 5 km |
| Bangka | 12–17 Dec 2022 | `bangka-2022.geojson` | 140 | 2 km |
| Belitung | 18–21 Dec 2022 | `belitung-2022.geojson` | 71 | 1.5 km |
| Gorontalo | Nov–Dec 2021 | `gorontalo-2021.geojson` | 303 | 1.5 km |
| Malang | Dec 2017–Mar 2026 | `malang-2017-2026.geojson` | 384 | 0.75 km |
| Bolaang Mongondow | 17–18 Jan 2024 | `bolaang-mongondow-2024.geojson` | 42 | 0.75 km |

All files are in `data/footprints/`. Individual photo GPS records were not supplied. The Sumatra screenshot was manually traced and aligned using seven GeoNames place markers, then generalized to cells within 8 km of the visual traces. Bangka and Belitung visible patch centers were separately georeferenced using seven place marker/label references per screenshot, with cells within 3.5 km and 2.5 km of those centers respectively. Gorontalo uses five place-label references and a 2.5 km trace buffer. The Bolaang Mongondow screenshot uses two approximate references (Bakan mine area and Deaga Bay Villa Putih) and a 1.5 km trace buffer; this fit has lower confidence and no independently validated error metric. The two visible Bolaang Mongondow clusters remain separate. Malang uses 16 visible patch centres and eight approximate town-label references, a constrained north-up Mercator fit, and a 1.5 km trace buffer. Outlying clusters near Kepanjen and Pasuruan are included. Control-fit RMSE measures consistency of reference-point alignment, not exact photo location accuracy. These are approximate coverage visualizations, not photo counts, travel routes, or measurements of visited area; coastal cells may overlap water. Reference coordinates, dates and methods are recorded in each GeoJSON. Rebuild with `node scripts/build-sumatra-footprint.cjs` `node scripts/build-bangka-belitung-footprints.cjs`, `node scripts/build-sulawesi-footprints.cjs`, and `node scripts/build-malang-footprint.cjs`; validate with `node scripts/check-footprint.cjs`. Future geotagged photos can refine these datasets without publishing every photograph.

## Run
Open https://donjoe1996.github.io/life_journey/ or use `python3 -m http.server 8000` locally. Internet access is needed for MapLibre GL JS, OpenFreeMap Liberty, Mapzen Terrarium terrain tiles, and exifr (photo metadata extraction). Terrain defaults to 1× vertical exaggeration. No photogrammetric camera orientation is inferred.

## Initial memory
Pelawangan, Mount Rinjani, Lombok. Owner-provided coordinate, approximate photo location; capture date and elevation unknown.


