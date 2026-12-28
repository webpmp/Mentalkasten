<p align="center">
  <img src="docs/screenshots/rolodex.png" alt="Mentalkasten Rolodex View" width="50%" />
</p>

# Mentalkasten

A tactile, local-first Zettelkasten personal knowledge management (PKM) app built for iPad, tablet, and mobile browsers. Designed around calm, full-screen workflows, physical index-card metaphors, and Apple Pencil friendliness.

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![React](https://img.shields.io/badge/React-18+-61DAFB?logo=react&logoColor=black)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?logo=tailwind-css&logoColor=white)
![Tabler Icons](https://img.shields.io/badge/Icons-Tabler-206BC4)



<p align="center">
  <img src="docs/screenshots/slip-box.png" alt="Mentalkasten Slip Box View" width="24%" />
  <img src="docs/screenshots/workbench.png" alt="Mentalkasten Workbench View" width="24%" />
  <img src="docs/screenshots/archive-data.png" alt="Mentalkasten Archive & Data Modal with Google Drive Backup and Local Files" width="24%" />
  <img src="docs/screenshots/print-preview.png" alt="Mentalkasten Print Preview" width="24%" />
</p>

## Philosophy

Most note-taking apps optimize for frictionless dumping and nested menus. **Mentalkasten** takes the opposite approach:

- **Tactile & Calm:** Clean, full-width layouts with restrained typography, generous breathing room, and subtle elevation instead of cramped overlays.
- **Mobile, iPad & Desktop Ready:** Responsive layouts tuned for phones, iPad, and desktop across **Rolodex**, **Slip Box**, **Workbench**, and the **Print Preview** / **Archive & Data** modals—with accessible tap targets, safe-area clearance, Apple Pencil Scribble support, a Sketch canvas, and keyboard-safe `16px` inputs that prevent mobile auto-zoom.
- **Local-First & Portable:** Everything lives in your browser's local storage with zero backend required. Back up anytime as JSON or export your library as plain Markdown (`.zip`).
- **Shape-Based Semantics:** Accessible, icon-driven indicators for both note types and link relationships—no stoplight color coding or tiny status dots.

## Features

### 1. Atomic Note System
- **Three Note Types:** Organize thoughts with **Fleeting**, **Literature**, and **Permanent** cards, each paired with distinct Tabler icons.
- **Preview-First Reading:** Cards open in clean, rendered Markdown by default with clickable `[[wiki-link]]` chips; tap any card body to jump straight into Edit mode.
- **Typed Bidirectional Links:** Connect notes with explicit relationship semantics (**Related**, **Supports**, **Disagrees**, **Structure**).
- **Touch-Friendly Linking:** Insert links with a searchable **`+ Link Note`** picker sheet (no need to handwrite `[[` brackets with Apple Pencil Scribble) or type `[[` inline with a keyboard.

### 2. Three Calm Workspaces
- **Rolodex View:** Flip vertically through your deck with a tactile right-hand scrubber dial and auto-dismissing icon/position tooltip.
- **Slip Box View:** Browse, search, and filter your full collection by note type or tags.
- **Workbench Synthesis View:** A full-width draft editor paired with a toggleable slide-over **Pull Notes** drawer (`Cluster` graph with hover/tap previews + `All Notes` search).

### 3. Built-In Sketch Canvas
Available in **Quick Capture**, **Note Cards**, and the **Workbench**:
- Freehand **Pen** plus geometric shape tools: **Line**, **Arrow**, **Rectangle**, and **Circle**.
- Compact **single-swatch Color Picker popover** with curated ink/editorial palettes and a custom hex picker.
- Unified **Undo/Clear** history covering both strokes and shapes, with tap-to-zoom attachments.

### 4. Customizable IDs, Tags & Settings
- **Card ID Formats:** Choose between **Timestamp** (`YYYYMMDDHHMM`), **Sequential** (`0001`), **Prefixed Sequential** (`A0001`), or **Folgezettel** (`1`, `1a`, `1a1`).
- **Opt-In ID Migration:** Switching formats lets you keep existing IDs untouched or atomically renumber existing cards and rewrite all `[[wiki-links]]` and connections.
- **Global Tag Manager:** View all tags with note counts, search, rename (with automatic deduplication/merging), or delete across the entire vault.

### 5. Backup & Restore
- **Google Drive Sync (Recommended):** Back up and restore directly inside your own Google Drive using client-side OAuth 2.0 (`drive.file` scope). Mentalkasten automatically creates two organized subfolders:
  - `Mentalkasten/Notes/` for daily JSON snapshots (`mentalkasten-notes-YYYY-MM-DD.json`).
  - `Mentalkasten/Markdown/` for optional Markdown archives (`mentalkasten-markdown-YYYY-MM-DD.zip`).
- **Auto-Save & Status Badge:** Optional session-based auto-save debounces JSON updates to Google Drive while you stay connected in the current tab (the access token stays in memory only and is never stored in `localStorage`). A compact corner badge on the header's **Archive & Data** icon shows syncing, synced, or reconnect status.
- **Multi-Snapshot Restore:** Choose from your last 5 Drive backups (including legacy `mentalkasten-backup.json` files) with a preview of the timestamp, filename, card count, and Workbench draft status before overwriting local data.
- **Local Files:** Export/import `.json` backups (for iCloud Drive, local Files, or offline storage) or download plain `.md` files in a `.zip` archive anytime.
- **Self-Hosting Setup:** See [GOOGLE_DRIVE_SETUP.md](./GOOGLE_DRIVE_SETUP.md) for instructions on creating your own Google Cloud OAuth Client ID.

### 6. Print & Themes
- **Hard-Copy Index Cards:** Print crisp black-and-white 3×5", 4×6", or US Letter / A4 (2×2 cut-out) sheets with Landscape orientation by default, optional crop marks, sketches, links, and tags.
- **Themes:** Switch between Warm Archival, Monochrome, and Coastal Muted palettes.

## Tech Stack

- **Framework:** React
- **Styling:** Tailwind CSS (CSS custom properties for theme tokens)
- **Icons:** [`@tabler/icons-react`](https://tabler.io/icons) (stroke: `1.75`)
- **Storage:** Client-side `localStorage`

## Getting Started

```bash
# Clone the repository
git clone [https://github.com/webpmp/Mentalkasten.git](https://github.com/webpmp/Mentalkasten.git)
cd Mentalkasten

# Install dependencies
npm install

# Start the development server
npm run dev
```
## Contributing

Contributions, bug reports, and UI/UX refinements are welcome. Feel free to open an issue, submit a pull request, or [send feedback](https://forms.gle/89mGoMZobd4G8vwF6).

## License

This project is licensed under the [MIT License](LICENSE).

## Further Reading

Mentalkasten is inspired by the Zettelkasten slip box method popularized by Niklas Luhmann. To learn more about the workflow and principles behind it, read [How to Take Smart Notes: One Simple Technique to Boost Writing, Learning and Thinking](https://link.amazon/B00WF4HdJ).

