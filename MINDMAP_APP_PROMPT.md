# Build "MindForge" — a full-featured mind-mapping app (XMind-style)

You are building a personal, self-hosted mind-mapping and brainstorming application, similar in scope to XMind, for my own use. Build it as a production-quality monorepo using **React (TypeScript) + FastAPI + PostgreSQL**, and run everything with **Docker Compose**.

Do NOT copy XMind's name, logo, icons, themes or any of its assets. All branding, icons and themes must be original. (You can rename "MindForge" later.)

Work in the **phases** listed at the end. At the end of each phase: run the app in Docker, run the tests, fix failures, update `README.md` and `PROGRESS.md`, then stop and give me a short summary before you start the next phase.

---

## 1. Tech stack (use exactly this unless you have a strong reason, and tell me if you change anything)

**Frontend**
- React 18 + TypeScript + Vite
- State: Zustand + Immer (document store). Undo/redo uses Immer patches (inverse patches), with a history limit of 200
- Canvas: custom **SVG** renderer for topics, connectors, relationships, boundaries and summaries. Use `@xyflow/react` ONLY if it really simplifies pan, zoom and minimap. The layout engine must be our own code (see §4)
- Routing: React Router
- Server state: TanStack Query
- UI: Tailwind CSS + Radix UI primitives (dialogs, menus, popovers, tooltips) + lucide-react icons
- Rich-text notes: TipTap
- Math: KaTeX
- Export: `html-to-image` / native SVG serialization for PNG and SVG, and `jspdf` for PDF
- Keyboard shortcuts: a small custom hotkey manager (configurable map)
- Tests: Vitest + React Testing Library. Playwright for end-to-end tests of the main flows

**Backend**
- Python 3.12, FastAPI, Pydantic v2
- SQLAlchemy 2.0 (async) + asyncpg, and Alembic for migrations
- Auth: email + password (argon2 hashing) and JWT access + refresh tokens in httpOnly cookies
- File uploads (images and attachments): stored on a Docker volume under `/data/uploads`, served through an authenticated endpoint. Put this behind a `StorageBackend` interface so S3/MinIO can be added later
- Tests: pytest + httpx AsyncClient, using a separate test database
- Lint/format: ruff + mypy for the backend, and eslint + prettier for the frontend

**Database**
- PostgreSQL 16
- The map content is stored as a **JSONB document**, so a whole sheet loads and saves in one go. Metadata, sharing, versions and search go in relational tables (see §3)

**Docker**
- `docker-compose.yml` with these services: `db` (postgres:16-alpine with a named volume and a healthcheck), `backend` (uvicorn, which runs Alembic migrations on start and waits for the db to be healthy), and `frontend` (a multi-stage build where Vite builds the app and **nginx** serves it and proxies `/api` to the backend)
- `docker-compose.dev.yml` override for development: Vite dev server with HMR, uvicorn `--reload`, and source code bind-mounted
- `.env.example` containing every variable (DB credentials, JWT secret, CORS origins, upload size limit, optional AI key). Never hard-code secrets
- `Makefile` targets: `up`, `dev`, `down`, `logs`, `migrate`, `test`, `lint`, `seed`, `backup-db`
- After running `docker compose up --build`, the app must work at `http://localhost:8080`

---

## 2. Feature list (build ALL of these across the phases)

### 2.1 Workspace & files
- Dashboard listing my maps in a grid or list view, with a thumbnail, title, last edited time, star/favourite, folders, search, and sorting
- Create a map: blank, from a template, or from a "skeleton" (a pre-built structure)
- Rename, duplicate, move to a folder, archive, and trash with restore (trash is permanently cleared after 30 days)
- **Multiple sheets per map** (tabs at the bottom): add, rename, reorder, duplicate, delete
- Autosave: debounced at 1.5s, with a status indicator ("Saving…", "Saved", "Offline – changes queued")
- **Version history**: an automatic snapshot every 10 minutes of editing plus manual "Save version". Includes a list view, read-only preview, and restore
- Recent files, and "Open last map" on startup

### 2.2 Topics (nodes)
- Central topic, main topics, subtopics, and **floating topics** (not attached to the tree)
- Keyboard-first editing: `Enter` adds a sibling, `Tab` adds a child, `Shift+Tab` promotes, `Delete` removes, `F2`/double-click edits, `Space` collapses/expands, arrow keys navigate, `Ctrl/Cmd+Z / Shift+Z` undo/redo, `Ctrl+C/X/V/D` copy/cut/paste/duplicate (including pasting plain text lines, which become topics), `Ctrl+F` find & replace
- Drag and drop to reorder, reparent, or detach into a floating topic, with drop indicators
- Multi-select (Shift/Ctrl-click and marquee selection) and bulk style or delete
- Collapse/expand a branch, "expand all / collapse all / expand to level N"
- **Drill down** (focus on one branch as a temporary root) with a breadcrumb back
- Multi-line text with a manual width / auto-wrap option
- "Insert before/after" and "Insert parent"

### 2.3 Topic content & attachments
- **Notes** (rich text with TipTap) shown with an icon and a hover preview
- **Labels** (tags), reusable across the map
- **Markers / stickers**: priority 1–9, task progress (0–100%), flags, stars, people, arrows, smileys, and symbols. Use an original SVG icon set
- **Images**: upload, paste from clipboard, drag in, resize, and position relative to the text
- **Hyperlinks**: web URL, link to another topic in the same map, or link to another map/sheet
- **File attachments** (uploaded to the backend)
- **Equations** (LaTeX, rendered with KaTeX)
- **Comments** on a topic (timestamped)
- **Task info**: start date, due date, assignee (free text), progress, and done checkbox

### 2.4 Structures & layouts (each must have its own layout algorithm, see §4)
- Mind map (balanced both sides, clockwise, anticlockwise)
- Logic chart (right / left)
- Org chart (down / up)
- Tree chart (right / left)
- Brace map
- Timeline (horizontal and vertical)
- Fishbone (left / right head)
- Matrix (rows × columns grid)
- **Tree table** (outline shown as nested table cells)
- The structure can be set for the whole map OR per branch (a subtree can use a different structure)
- Free positioning for floating topics, and an option to manually nudge a topic offset

### 2.5 Connectors & extras
- **Relationships**: curved arrows between any two topics, with draggable control points, an editable label, and line style/colour/arrow-head options
- **Boundaries**: a shape that encloses a branch or sibling range, with a title and style options
- **Summaries**: a bracket covering a range of siblings with a summary topic
- **Callouts**: a speech-bubble topic attached to a topic

### 2.6 Styling & themes
- Per-topic style: shape (rect, rounded, ellipse, capsule, diamond, underline, none), fill, border (colour/width/dash), font family/size/weight/italic/colour, text alignment, padding, branch line style (curved, straight, elbow, tapered), line colour/width
- **Themes**: at least 10 original themes (light + dark variants), defining colours per level and line styles
- **Colour themes / rainbow branches**: automatic colour per main branch from a palette
- Copy/paste style (format painter), and "reset style"
- Map background colour, plus an option for a subtle background pattern
- "Compact layout" and spacing controls (sibling gap, level gap)
- App-wide dark mode

### 2.7 Views & modes
- **Outline view**: an editable indented list that stays in sync with the map in both directions (same store). Typing in the outline creates topics
- **Zen mode**: distraction-free full screen editing
- **Pitch / presentation mode**: auto-generate slides by walking the tree (one slide per main branch, then drilling into subtopics) with animated camera transitions and keyboard navigation. I can reorder or hide slides
- **Gantt view**: topics that have task dates are shown on a Gantt chart, and editing dates there updates the topics
- Minimap, zoom (wheel/pinch and the controls 25%–400%, plus "fit to screen" and "centre on root"), and pan (space-drag, middle mouse, trackpad)
- Find & replace across all sheets, with highlighting and next/previous
- Filter by marker or label (dim non-matching topics)
- **Brainstorm mode**: quickly dump ideas onto a board, then group them into branches

### 2.8 Import / export
- **Export**: PNG (with a scale option and transparent background option), SVG, PDF (single page fit or multi-page), Markdown, OPML, plain-text outline, JSON (our native format), and CSV for the tree table
- **Import**: Markdown (headings and nested lists), OPML, plain indented text, our JSON format, and **`.xmind` files** (it's a zip that contains `content.json`; map its topics, notes, labels, markers, relationships and boundaries as well as possible, and report anything skipped)
- Print-friendly export

### 2.9 Templates
- A template gallery with at least 12 original templates (e.g. SWOT, project plan, meeting notes, study roadmap, weekly planner, book summary, decision tree, fishbone root cause, org chart, timeline, brainstorm, learning path)
- "Save current map as template"

### 2.10 Sharing (personal use, so keep it simple)
- Generate a **read-only share link** (unguessable token) that can be revoked, with optional expiry and password
- The public viewer page supports pan and zoom with no editing

### 2.11 AI assist (optional; only enabled if `AI_API_KEY` is set in `.env`)
- "Generate map from a topic or prompt", "Expand this branch with N ideas", "Summarise branch into a note", "Convert pasted text to a map"
- Put this behind a provider interface in the backend so the model or provider can be swapped. Stream results in and make them undoable as one step
- If no key is set, hide all AI UI

### 2.12 Quality & UX
- Smooth handling of maps with 2,000+ topics: virtualise or cull offscreen SVG, memoise the layout, and only recompute affected subtrees
- Accessible: keyboard navigation everywhere, ARIA labels, and focus rings
- Context menus (right-click) for topics, the canvas and relationships
- Inspector side panel (style / structure / topic info / notes tabs) that can be collapsed
- Toast notifications and error boundaries
- Offline-tolerant: queue saves in IndexedDB when the API is unreachable, then retry
- Settings page: default theme, default structure, autosave interval, shortcut list, language placeholder (English only for now)

---

## 3. Data model

**Postgres tables (SQLAlchemy models + Alembic migrations):**
- `users` (id UUID, email unique, password_hash, display_name, created_at)
- `folders` (id, user_id, name, parent_id nullable, created_at)
- `maps` (id, user_id, folder_id nullable, title, thumbnail_path, is_starred, is_template, archived_at, deleted_at, created_at, updated_at, `revision` int for optimistic locking)
- `sheets` (id, map_id, title, position, `content` JSONB, updated_at)
- `map_versions` (id, map_id, created_at, label nullable, `snapshot` JSONB of all sheets, is_auto bool)
- `attachments` (id, user_id, map_id, filename, mime, size, storage_key, created_at)
- `share_links` (id, map_id, token unique, password_hash nullable, expires_at nullable, revoked_at nullable, created_at)
- `templates` (id, owner_id nullable for built-in ones, name, category, preview_path, `content` JSONB)
- `topic_search` (map_id, sheet_id, topic_id, text tsvector), kept up to date on save, for full-text search across maps

**Sheet `content` JSONB shape (define TypeScript types AND matching Pydantic models, and keep them in sync):**
```jsonc
{
  "schemaVersion": 1,
  "rootTopicId": "t_root",
  "structure": { "type": "mindmap", "variant": "balanced" },
  "theme": { "id": "aurora-light", "overrides": {} },
  "topics": {
    "t_root": {
      "id": "t_root", "title": "Central Topic", "parentId": null,
      "children": ["t_1", "t_2"], "collapsed": false,
      "structureOverride": null,
      "style": {}, "notes": null, "labels": [], "markers": [],
      "image": null, "hyperlink": null, "attachments": [],
      "equation": null, "task": null, "comments": [],
      "offset": null, "isFloating": false, "position": null
    }
  },
  "relationships": [{ "id": "r_1", "from": "t_1", "to": "t_2", "label": "", "controlPoints": [], "style": {} }],
  "boundaries":    [{ "id": "b_1", "parentId": "t_root", "range": [0, 1], "title": "", "style": {} }],
  "summaries":     [{ "id": "s_1", "parentId": "t_root", "range": [0, 1], "topicId": "t_sum" }],
  "callouts":      [{ "id": "c_1", "topicId": "t_1", "calloutTopicId": "t_c1" }],
  "pitch": { "slides": [] },
  "floatingTopicIds": []
}
```
- Use a flat `topics` map with parent/children IDs (not nested JSON), so moves, undo and diffs are cheap
- Write a migration function for every `schemaVersion` bump

**Saving:** `PUT /api/sheets/{id}` with the full content and the `revision`. If the revision doesn't match, return 409 so the frontend can show a "reload / keep mine" dialog.

---

## 4. Layout engine (frontend, `src/layout/`)
- A pure TypeScript module: `layout(sheet, measure) => Map<topicId, {x, y, width, height}>` plus connector paths
- Text measurement uses an offscreen canvas and caches results by (text, style)
- One file per structure (`mindmap.ts`, `logic.ts`, `org.ts`, `tree.ts`, `brace.ts`, `timeline.ts`, `fishbone.ts`, `matrix.ts`, `treeTable.ts`), all sharing a common interface
- Supports a per-branch `structureOverride` (lay out the subtree with its own algorithm, then place it as one block)
- No overlapping topics; respects spacing settings and collapsed branches
- Unit tests for every layout (no overlaps, deterministic output, collapsed branches hidden)

---

## 5. API (FastAPI, everything under `/api`, OpenAPI docs at `/api/docs`)
- `auth`: register, login, logout, refresh, me
- `folders`: CRUD
- `maps`: list (filters: folder, starred, archived, trash, search query, sort), create (blank/template), get, update meta, duplicate, archive, trash, restore, permanent delete
- `sheets`: list by map, create, get, update content (with revision), reorder, duplicate, delete
- `versions`: list, create manual, get, restore
- `attachments`: upload (size + MIME validation), download (auth-checked), delete
- `templates`: list, get, create from map, delete own
- `share`: create, list, revoke; public `GET /api/public/{token}` (password check if set)
- `import`: upload `.xmind` / `.md` / `.opml` / `.txt` and return a new map
- `export`: server-side endpoints only where client-side export isn't practical (e.g. OPML/Markdown of a whole multi-sheet map)
- `search`: full-text search across all my maps' topics
- `ai` (only when enabled): generate, expand, summarise, with streaming (SSE)
- `health`: liveness + db check
- Consistent error format, request validation, rate limiting on auth endpoints, CORS from env, structured JSON logging

---

## 6. Project structure
```
mindforge/
  docker-compose.yml
  docker-compose.dev.yml
  .env.example
  Makefile
  README.md
  PROGRESS.md
  backend/
    Dockerfile
    pyproject.toml
    alembic/  alembic.ini
    app/
      main.py  config.py  db.py
      models/  schemas/  routers/  services/  storage/  ai/  importers/  exporters/
    tests/
  frontend/
    Dockerfile  nginx.conf
    package.json  vite.config.ts  tailwind.config.ts
    src/
      app/  pages/  components/  canvas/  layout/  store/  hooks/
      features/ (outline, pitch, gantt, zen, brainstorm, inspector, search, templates, share, ai)
      io/ (import/export)  themes/  icons/  types/  api/
    tests/  e2e/
```

---

## 7. Phases (do them in order, and stop after each one for me to review)

1. **Foundation**: monorepo, Docker Compose (prod + dev), Postgres + Alembic, FastAPI skeleton with health + auth, React app shell with routing, login/register, dashboard listing empty maps. `docker compose up --build` works.
2. **Core editor**: the sheet JSON model (TS + Pydantic), Zustand store with undo/redo, SVG canvas with pan/zoom, the **mind map** layout, topic creation/editing with keyboard shortcuts, select, drag-reparent, collapse, autosave with revision handling.
3. **Content**: notes, labels, markers, images, hyperlinks, attachments, equations, comments, task info, and the inspector panel.
4. **All structures**: logic, org, tree, brace, timeline, fishbone, matrix, tree table, per-branch overrides, floating topics, with layout unit tests.
5. **Connectors & styling**: relationships, boundaries, summaries, callouts, the full style system, 10+ themes, rainbow branches, format painter, dark mode.
6. **Views**: outline view (synced), zen mode, pitch mode, Gantt view, minimap, find & replace, filters, drill-down, brainstorm mode.
7. **Files**: multi-sheets, folders, star/archive/trash, version history, templates (12+ built-in), skeletons.
8. **Import/export**: all formats in §2.8, including `.xmind` import, with tests using sample files.
9. **Sharing + AI**: read-only share links and public viewer; the optional AI assist behind the feature flag.
10. **Hardening**: performance with a 2,000-topic map, offline save queue, accessibility pass, error handling, Playwright end-to-end tests for the main flows, `make backup-db`, and final README with setup steps, screenshots placeholders, and shortcut list.

---

## 8. Rules while working
- Plan before coding each phase; list the files you'll create or change.
- Keep functions small and typed. No `any` in TypeScript unless commented why.
- Every backend endpoint has at least one test. Every layout has unit tests.
- Never commit `.env` or secrets.
- If something in this spec is ambiguous, pick the simplest sensible option, note it in `PROGRESS.md`, and keep going.
- After each phase, confirm `docker compose up --build` still works from a clean state.
