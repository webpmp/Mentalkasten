<p align="center">
  <img src="docs/screenshots/rolodex.png" alt="Mentalkasten Rolodex View" width="50%" />
</p>

# Mentalkasten

A tactile, local-first Zettelkasten PKM app for mobile, tablet, and desktop browsers, built around physical index-card metaphors and Apple Pencil support.

<p align="center">
  <img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-38B2AC?logo=tailwind-css&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Icons-Tabler-206BC4" alt="Tabler Icons" />
  <br>
  <a href="https://github.com/webpmp/Mentalkasten/actions/workflows/ci.yml">
    <img src="https://github.com/webpmp/Mentalkasten/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" />
  </a>
  <a href="https://github.com/webpmp/Mentalkasten/actions/workflows/deploy.yml">
    <img src="https://github.com/webpmp/Mentalkasten/actions/workflows/deploy.yml/badge.svg?branch=main" alt="Deploy to GitHub Pages" />
  </a>
</p>
<p align="center">
  <img src="docs/screenshots/slip-box.png" alt="Mentalkasten Slip Box View" width="24%" />
  <img src="docs/screenshots/workbench.png" alt="Mentalkasten Workbench View" width="24%" />
  <img src="docs/screenshots/archive-data.png" alt="Mentalkasten Archive & Data Modal with Google Drive Backup and Local Files" width="24%" />
  <img src="docs/screenshots/print-preview.png" alt="Mentalkasten Print Preview" width="24%" />
</p>

## Philosophy

- **Tactile & Calm:** Clean, full-width layouts with generous breathing room and subtle elevation.
- **Built for Touch & Pencil:** Responsive across phone, iPad, and desktop with Scribble support, accessible tap targets, and zero auto-zoom friction.
- **Local-First & Portable:** Stored entirely in browser local storage with no backend required. Export anytime as JSON or Markdown (`.zip`).
- **Shape-Based Semantics:** Icon-driven indicators for note types and link relationships instead of color coding.

## Features

- **Atomic Notes:** **Fleeting**, **Literature**, and **Permanent** cards with preview-first Markdown rendering, clickable `[[wiki-links]]`, typed bidirectional links (**Related**, **Supports**, **Disagrees**, **Structure**), and a touch-friendly **`+ Link Note`** picker.
- **Three Workspaces:**
  - **Rolodex:** Flip through your deck vertically with a right-hand scrubber dial.
  - **Slip Box:** Browse, search, and filter notes by type or tags.
  - **Workbench:** Full-width draft editor with a slide-over **Pull Notes** drawer (`Cluster` graph and `All Notes` search).
- **Sketch Canvas:** Built into Quick Capture, Note Cards, and Workbench—supports freehand pen, geometric shapes, text, curated ink palettes, undo/redo history, pinch-to-zoom, and tap-to-zoom previews.
- **Customizable IDs & Tags:** Supports **Timestamp**, **Sequential**, **Prefixed Sequential**, or **Folgezettel** IDs (with opt-in migration that rewrites existing `[[wiki-links]]`), plus a global tag manager for renaming, merging, and deleting tags.
- **Backup & Restore:** Client-side **Google Drive Sync** (OAuth 2.0 `drive.file` scope) automatically backs up both your **Slip Box notes** (`notes/`) and **Workbench drafts** (including archived drafts in `archive/`) as Markdown files and JSON snapshots, plus optional Markdown `.zip` archives. See [`GOOGLE_DRIVE_SETUP.md`](GOOGLE_DRIVE_SETUP.md) for setup details.

---

Found a bug or have an idea? [Report an issue](https://github.com/webpmp/Mentalkasten/issues/new?template=bug_report.yml) or [request a feature](https://github.com/webpmp/Mentalkasten/issues/new?template=feature_request.yml).

