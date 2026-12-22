# Life Journey

A geography-first personal photo atlas. Built in plain HTML, CSS and JavaScript for GitHub Pages, with no application backend.

## First memory
Pelawangan, Mount Rinjani, Lombok. Owner-provided manual point: latitude -8.393945095691283, longitude 116.44039212803884. Photo location is approximate; capture date is unknown. The supplied WebP has no GPS or capture-time EXIF metadata.

## Run
Open through GitHub Pages or use `python3 -m http.server 8000` locally. The browser retrieves a MapLibre GL JS library, OpenFreeMap Liberty basemap and Mapzen Terrarium elevation tiles from third-party providers. Internet access is required for live terrain. MapLibre uses real DEM relief; vertical exaggeration defaults to 1×.

## Add a memory
Save a public-safe photo in assets/photos and append a GeoJSON Point feature to data/memories.geojson, using [longitude, latitude] in WGS84. Use a unique id, title, place, date (ISO format or null), photo path, alt text, note, locationSource, and locationAccuracy. Strip private EXIF and review coordinates before committing. Public GitHub repository files are accessible even before Pages deployment.

## Publish
After merging the first PR, go to Settings → Pages → Deploy from a branch → main → /(root) → Save. The expected URL is https://donjoe1996.github.io/life_journey/. It will only work after Pages is enabled and builds.
