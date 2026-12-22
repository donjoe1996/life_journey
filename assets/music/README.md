# Life Journey soundtrack

The supplied audio is converted to 64 kbps stereo MP3, split into nine consecutive segments `soundtrack-00.mp3` through `soundtrack-08.mp3` (about 24 minutes total). No external player or video area is required.

`soundtrack.js` plays the tracks in sequence, loops the whole playlist, and retries on a user tap if the browser blocks audible autoplay or a network error occurs. There may be a brief buffering gap at segment boundaries. Opening a video memory pauses the soundtrack; closing it resumes playback if it was active.

When replacing the soundtrack, update the segment count and files together. Only publish audio you have permission to share.
