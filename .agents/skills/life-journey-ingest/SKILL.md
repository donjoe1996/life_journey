---
name: life-journey-ingest
description: Add, correct, or import personal photos and videos into the Life Journey geographic memory atlas (donjoe1996/life_journey). Use for Google Photos share links, uploaded images/videos, geotags, capture dates, and new memory PRs; also when the user says "add this photo" in Life Journey context.
---

# Life Journey: add memories

Repository: https://github.com/donjoe1996/life_journey. Live site: https://donjoe1996.github.io/life_journey/. Static GitHub Pages; the catalog drives Chronicle, markers, buffered bounds and chronological animation.

## 1. Acquire and identify
- Read current main's README.md, memory-store.js, data/index.json, a similar memory record and validation scripts. Check open PRs and existing IDs, dates, assets and source to avoid duplicates or lost index entries.
- Download the actual shared file, not a screenshot or remote URL hotlink. For Google Photos, prefer a permitted original download; inspect the share page's media type, filename, display dates and dimensions. A video may have a JPEG preview: do not silently treat it as a photo. If download is blocked, ask for the original upload or permission to use the available still. Do not attempt to bypass access restrictions.
- Inspect the full image/video, EXIF (DateTimeOriginal, offset, GPS), and video metadata (ffprobe duration, creation time, rotation, GPS). Distinguish capture dates from share/upload/file-modification dates; avoid claiming EXIF if only filename or share-page metadata exists. Keep uncertain date evidence labeled, ask if ambiguous. Never invent dates, time zones or altitude.
- Use embedded GPS when credible or a user-provided coordinate/Google Maps pin (resolve a short link to its actual pin, not viewport center). If neither exists, verify a recognizable landmark against reliable sources and ask when ambiguous. Do not publish a guessed location. Ask concise missing-information questions; pause pending a usable coordinate. Flag that landmark pins are approximate, not camera GPS. Date may be unknown or year-only if supported by the evidence.

## 2. Prepare source-of-truth files
- Use a stable unique slug ID, and derive matching filenames via MemoryStore.expectedPaths(record). Date-first stem: YYYY-MM-DD--slug, YYYY--slug for year-only, undated--slug for unknown. Preserve existing immutable IDs on edits.
- Photos: correct orientation, preserve composition and aspect ratio, resize to max 1600 px on longest edge without upscaling, encode WebP (~quality 85), strip private EXIF. Save assets/photos/<stem>.webp.
- Videos: retain an actual playable MP4 (H.264/yuv420p, AAC if audio exists, faststart); avoid unnecessary quality loss and keep size practical for GitHub Pages. Use ffprobe to validate duration and codecs, generate a representative WebP poster without black frames. Store assets/videos/<stem>.mp4 and assets/photos/<stem>.webp. Confirm if only a still is requested.
- Add one data/memories/<stem>.json per item. Copy the current schema from an existing record: GeoJSON Feature Point geometry [longitude, latitude], schemaVersion, stable id; properties.id, title, place, photo, alt, note, locationSource, locationAccuracy; capture.date/time/timezone/precision/source/verified/originalFilename; terrain.elevationMeters/elevationSource/verticalDatum (null if unknown); view.zoom/pitch/bearing/exaggeration as presentation parameters. For video add properties.media = {type:"video",src:"assets/videos/<stem>.mp4",durationSeconds:<actual>}. Use descriptive neutral alt text; do not invent stories.
- Add record path relative to data/ to the latest data/index.json without dropping existing records; keep date ordering. Do not hard-code another marker, route, or photo in app.js. Preserve the 50 km extent buffer, persistent markers and all footprint layers. Undated items remain out of chronological playback.
- Only commit the media intended for this public website, necessary metadata, and index. Avoid publicizing raw private collection links, sensitive metadata or precise sensitive places without user approval. Source references in metadata must not contain credentials. Save original separately only if user requests reuse/archive.

## 3. Verify and publish
- Validate actual media readability/dimensions and matching paths, capture provenance, longitude/latitude order and uniqueness. Run every current scripts/check-*.cjs with Node; at minimum catalog, map, chronicle, journey, atlas, video, orbit and footprint. If an asset or test cannot be verified, disclose it instead of claiming success.
- Refresh main immediately before committing; reconcile concurrent additions. Create one branch and pull request for the new memory batch (or correction). Use GitHub connector if direct push is unavailable. Inspect the PR status and changed paths. Do not merge without the user's request.
- Report place, date/time, coordinates, source/uncertainty, filename, memory count, test results and PR link. State that the website changes after merge/deploy, not before.
