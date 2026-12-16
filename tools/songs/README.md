# LightCity songs

The Audio page has a separate LightCity songs section. The song catalogue and audio files use the existing R2 bucket under `songs/`, separate from older messages under `archive/`. The source folder is never modified.

In LightCity Studio for Windows, open Content library, choose the website project and the songs folder, then select Upload songs. The importer copies or links MP3s for processing, converts supported WAV, M4A, MP4 and MPEG audio to MP3, verifies each upload, and keeps the original files. Run Upload songs again when adding files. Successful imports clear their temporary staging folder; interrupted staging folders can be inspected before cleanup.

Studio can rename, hide and show catalogue entries. Hiding removes a song from the public list but preserves its uploaded audio and local original. Catalogue updates use ETag conditions so concurrent edits do not silently overwrite one another. Public caches may take around a minute to refresh.

The Studio integration requires a desktop build that includes the songs bridge and a configured local archive-storage credential. Hosted Studio without the desktop app shows an explanation instead of exposing local credential controls. The website and audio callable must be deployed together, and Android needs a new app build because the audio views are bundled.
