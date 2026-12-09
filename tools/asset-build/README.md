# Website asset build

Edit the readable website files normally. The GitHub Actions publishing workflow builds the site and then optimizes the generated `v2`, `script` and `style` assets before uploading the website artifact. It does not rewrite the source files. This applies only when the repository uses the configured Actions publishing workflow.

The Android build helper runs the same optimizer on `_windows-build-latest` before copying assets into the app. The helper installs the pinned dependencies with `npm ci`; Node.js and npm must be installed.

To test against an existing generated build, run:

```powershell
npm ci --prefix tools/asset-build
node tools/asset-build/optimize.mjs _windows-build-latest
```

The optimizer only accepts named generated build folders and never writes to the source tree. It does not currently optimize legacy article HTML pages.
