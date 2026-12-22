# Life Journey

A geography-first personal photo atlas. Plain HTML, CSS and JavaScript on GitHub Pages; no application backend.

## Data contract (schema version 1)
- `data/index.json`: lists relative JSON record paths. The index has no photo metadata.
- `data/memories/<id>.json`: one independent JSON document per photo, a valid WGS84 GeoJSON Point Feature, with coordinates in [longitude, latitude] order.
- `assets/photos/<id>.webp`: display-optimized image, separate from the record.
- `memory-store.js`: loads and validates records, assembles a FeatureCollection at runtime. Redesign the layout independently.

Each record has an immutable unique ID, title, place, photo path, alt text, note, coordinate source and accuracy; capture date (ISO YYYY-MM-DD), optional local time and time zone or offset, and precision; optional terrain elevation in metres, source and vertical datum; optional preferred view (zoom, pitch, bearing, exaggeration). Unknown values are null, never invented. The view is presentation metadata, not a measurement of the terrain. Geometry remains the authoritative location.

## Add or edit a memory
1. Open Add memory from the atlas. Drop/select a photo, review extracted GPS and capture date, or click the terrain/enter coordinates.
2. Enter title, ID and any notes. Review the coordinates for public sharing.
3. Prepare files. The browser re-encodes the image as WebP (max 1600 px), without copying EXIF. Download the photo, record and updated index.
4. Commit the image into assets/photos/, the record into data/memories/, and replace data/index.json together in a branch/PR. For multiple additions, use the latest index each time or merge their paths before committing.
5. To update an existing record, edit its JSON or replace its image while preserving the ID. The editor currently exports new records only.

The catalog and photos are public in GitHub; website visitors never need to authenticate. Do not commit private photos, exact sensitive locations, credentials or unreviewed metadata. No files are uploaded by the editor; publishing requires authenticated GitHub access.

## Run
Open https://donjoe1996.github.io/life_journey/ or use `python3 -m http.server 8000` locally. Internet access is needed for MapLibre GL JS, OpenFreeMap Liberty, Mapzen Terrarium terrain tiles, and exifr (photo metadata extraction). Terrain defaults to 1× vertical exaggeration. No photogrammetric camera orientation is inferred.

## Initial memory
Pelawangan, Mount Rinjani, Lombok. Owner-provided coordinate, approximate photo location; capture date and elevation unknown.
