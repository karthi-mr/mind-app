# Progress

| Phase | Status |
| --- | --- |
| 1. Foundation | ✅ Done (2026-12-21) |
| 2. Core editor | ✅ Done (2026-12-21) |
| 3. Content | ✅ Done (2026-12-21) |
| 4. All structures | ✅ Done (2026-12-21) |
| 5. Connectors & styling | ✅ Done (2026-12-21) |
| 6. Views | ✅ Done (2026-12-21) |
| 7. Files | ✅ Done (2026-12-21) |
| 8. Import/export | ✅ Done (2026-12-21) |
| 9. Sharing + AI | ✅ Done (2026-12-21) |
| 10. Hardening | ✅ Done (2026-12-22) |

## Phase 1: Foundation

**Built**
- Monorepo with Docker Compose for prod (`db`, `backend`, `frontend`) and a dev override (Vite HMR, uvicorn `--reload`, bind mounts). The Makefile has every target from the spec.
- Postgres 16 with a healthcheck and a named volume. The backend waits for the db to be healthy, then runs `alembic upgrade head` on start (with retries).
- Alembic migration `0001` creates **every** table from §3 (users, folders, maps, sheets, map_versions, attachments, share_links, templates, topic_search with a GIN index), so later phases only add columns when they need to.
- FastAPI: `/api/health`, `/api/config` (feature flags), auth (register, login, logout, refresh, me), and maps list/create/get. It also has the error envelope, request validation, in-memory rate limiting on auth, CORS from env, and JSON logging.
- The `StorageBackend` protocol + `LocalStorage` are in place (used from Phase 3).
- React: routing, protected routes, login/register, the app shell (account menu, dark-mode toggle), and a dashboard with grid/list, search, sort, and the All/Starred/Archived/Trash views. Opening a map shows a placeholder page until Phase 2.

**Tests**: 17 backend (pytest against `mindforge_test`), 7 frontend (Vitest + RTL). ruff, mypy `--strict`, eslint, prettier and tsc are all clean.

**Verified**: `docker compose down -v && docker compose up --build` from a clean state. Ran the API smoke test through nginx, `make seed`, `make backup-db` and `make dev`. In a real browser I signed in, saw the dashboard, created a map, and used dark mode and list view.

## Phase 2: Core editor

**Built**
- **Sheet model**: TypeScript types (`frontend/src/types/sheet.ts`) and matching Pydantic models (`backend/app/schemas/sheet.py`) for the whole §3 JSON shape, including the fields later phases will fill in. The backend rejects unknown fields and checks tree integrity: every topic is reachable exactly once, parent/child links agree, and relationships and groups point at real topics. Per-`schemaVersion` migrations exist on both sides, with a v0→v1 step that fills in defaults.
- **Sheets API**: list a map's sheets, get one, and save one (`PUT /api/sheets/{id}` with `revision`). Saves lock the map row and return 409 `revision_conflict` with `currentRevision` when stale. Each save rebuilds `topic_search` (title, labels, note text). Also `PATCH /api/maps/{id}` for renaming and starring.
- **Layout engine** (`src/layout/`): pure and deterministic. Text is measured with an offscreen canvas and cached by text + style. `mindmap.ts` supports the balanced, clockwise and anticlockwise variants, splitting main topics by subtree height. A shared horizontal-subtree placer and builder are ready for Phase 4's structures. Collapsed branches are skipped, floating topics are laid out from their `position`, and connector paths are curves.
- **Document store**: Zustand + Immer `produceWithPatches`, with undo/redo by inverse patches (limit 200). Undo also restores the selection. Pure topic ops cover add child/sibling, insert before/after/parent, promote, move with a cycle check, delete (which also cleans up relationships and groups), collapse, expand all/collapse all/expand to level N, duplicate, and copy/paste of subtrees and plain-text outlines.
- **SVG canvas**: pan (Space+drag, middle mouse, scroll), zoom 25–400% (Mod+wheel or pinch around the cursor, toolbar buttons, fit to screen, centre on root), click/Shift/Mod selection, marquee selection, and drag to reparent or reorder with drop indicators and a ghost. Also an in-place text editor, type-to-edit, collapse toggles that show the hidden count, offscreen culling, a dot grid, light and dark colours, ARIA tree roles and a live region that announces the selection.
- **Hotkey manager** (`src/hooks/hotkeys.ts`) with a configurable keymap (`features/editor/keymap.ts`) and a shortcuts dialog.
- **Autosave**: `SaveController` debounces at 1.5s and sends one request at a time, re-saving edits made while a request was in flight. The status indicator shows Saving…, Saved, Unsaved changes, Offline – changes queued (retries with backoff and on the `online` event), Changed elsewhere (conflict dialog: Reload / Keep mine), or Not saved (validation error). Pending edits are flushed when you leave the editor, and the browser warns before you close a tab with unsaved changes.

**Tests**: 36 backend (sheet schema/integrity/migrations, sheets API, conflicts, search index, ownership, rename) and 74 frontend (mind map layout: no overlaps on a 780-topic map, deterministic, collapsed hidden, variants, wrapping and caching; topic ops; clipboard; store/undo limit; hotkeys; navigation; autosave controller; editor page keyboard flows; dashboard). Lint, mypy --strict and tsc are clean.

**Verified in a browser** (production build in Docker, clean volumes):
- built a map with only the keyboard, and the long topic text wrapped
- autosave reached "Saved" and the content survived a reload
- dragged a topic to reparent it
- pasted an indented outline, which became a nested branch
- forced a 409 by saving from outside (curl): the conflict dialog appeared, Reload pulled in the other change, and the next edit saved cleanly
- Ctrl+wheel zoom works

**Bugs found and fixed while testing**
- With the central topic selected together with other topics, Delete, Duplicate and Promote did nothing, because the root "contains" everything. The root is now filtered out first.
- Arrow-key navigation could jump to a distant sibling that was only slightly in the arrow's direction. The direction cone is tighter now, and a regression test covers it.
- A mouse-wheel notch with Ctrl zoomed about 2.7×. It's now about 15% per notch; trackpad pinch is unchanged.
- The dev container kept stale `node_modules` after a dependency was added. `frontend/scripts/ensure-deps.sh` now runs `npm ci` when the lockfile hash changes.

## Phase 3: Content

**Built**
- **Attachments API**: `POST /api/maps/{id}/attachments` (multipart), `GET /api/maps/{id}/attachments`, `GET /api/attachments/{id}` (owner only, `?download=true` forces a download), `DELETE /api/attachments/{id}`. Files go through the `StorageBackend` (local disk on the `uploads` volume, I/O off the event loop). Uploads are read in chunks and stopped at `MAX_UPLOAD_MB` (413). The type comes from an extension allowlist and must match the file's signature (415 otherwise). Filenames are cleaned. Responses send `nosniff`, a sandboxing CSP, and `inline` only for raster images.
- **Stricter content validation**: links must be http(s)/mailto, images must come from our attachment endpoint or https, marker ids and attachment ids have fixed formats, task dates are `YYYY-MM-DD`, and labels, comments, notes and equations have size limits.
- **Original marker set** (`src/icons/`): priority 1–9, progress (0–100% in eighths), flags, stars and people in 7 colours, 8 arrows, 7 smileys and 10 symbols, all drawn as simple SVG on a 20×20 grid. Priority, progress, flag, star, arrow and smiley allow one marker per group; people and symbols can stack.
- **Topic content layout**: markers sit before the text and indicator icons (notes, link, attachments, comments, task) after it. Equations (KaTeX) go under the text, images above, below, left or right of it, and labels flow into rows at the bottom. All of it is measured, so the layout engine spaces topics correctly. Measurements are redone once web fonts finish loading.
- **Canvas**: clicking an indicator opens the right inspector tab, or follows the link (web links open in a new tab, topic links select and reveal the topic, map links open the map). Hovering the notes icon shows a sanitised rich-text preview. Clicking a marker opens the marker picker. Selected images get a resize handle (aspect ratio kept). You can paste an image or file, or drop files onto a topic. The selected topic stays in view when it grows or the inspector opens.
- **Inspector panel** (collapsible, remembered): *Style* (fill, text and border colours, border width, font size, bold, italic, alignment, wrap width; works on multi-selection), *Structure* (mind map balanced, clockwise or anticlockwise), *Topic* (markers, labels with reuse and suggestions, link to a web page, topic or map, image upload, size and position, attachments with download, LaTeX with live preview and errors, task start, due, assignee, progress and done, timestamped comments), *Notes* (TipTap rich text: bold, italic, strike, code, headings, lists, quote, links).
- **Undo coalescing**: rapid edits with the same key (typing notes or an equation, dragging a slider or resize handle) merge into one undo step.
- Toast messages for upload errors. New shortcuts: `Mod+I`, `Mod+Alt+N`, `Mod+K`.

**Tests**: 65 backend (+ attachments: upload, list, download headers, delete, 7 rejected file kinds, size limit, owner-only, filename cleaning; + content validation: 8 valid and 9 unsafe/invalid cases) and 124 frontend (+ content ops, content layout with no overlapping parts for every image placement, marker set, note sanitising, undo coalescing, inspector flows, image drop upload, resize handle).

**Verified in a browser** (production build, clean volumes): added markers, labels, a web link, an equation, task info, a comment and rich-text notes to a topic; uploaded a PNG (shown on the canvas via the authenticated endpoint) and a text attachment; dragged the resize handle; hovered the notes preview. Then I confirmed through the API that all of it was saved.

**Fixed while testing**: the notes editor showed the global focus ring as a stray line, and the selected topic could end up hidden behind the newly opened inspector.

## Decisions & deviations (ambiguities resolved)

- **Repo root**: the monorepo lives directly in this folder instead of a nested `mindforge/` directory.
- **Test database**: the test suite creates `mindforge_test` itself if it's missing, so it doesn't need a Postgres init script. This also works on an existing volume.
- **`topic_search`** has an extra `plain_text` column next to the `tsvector`, for showing result snippets.
- **Case-insensitive email**: emails are stored lowercased, with a unique index on `lower(email)`.
- **Login accepts any email string**. Only register validates the format, because strict validation rejects addresses like `*.local`.
- **Refresh tokens are stateless JWTs** (no server-side revocation list). Logout clears both cookies. That's simple and fine for personal use. A denylist can be added later.
- **Rate limiting is in-memory** (per IP + path, sliding 60s window). That works for a single backend instance.
- **Dev images are tagged `:dev`**, so building dev never overwrites the prod images.
- **Vitest 3** instead of 2, so it shares Vite 6 with the app.
- **React Router v6** with the v7 future flags turned on.
- **`/api/config`** is a small public endpoint that tells the UI whether AI is enabled, so AI UI can be hidden before login.
- **Revision = map revision.** `maps.revision` is the optimistic-locking counter (as in §3). Saving any sheet bumps it, so a save conflicts if anything in the map changed. That's simple and safe for multi-sheet maps.
- **Sheet API envelopes are snake_case** like the rest of the REST API. Only the sheet `content` JSON is camelCase (it's the document format).
- **Style objects are sparse.** Unset style fields are omitted from stored JSON rather than saved as `null`.
- **Notes are stored as `{html, text}`**: TipTap's HTML, plus plain text for search and hover previews (Phase 3).
- **Navigation is spatial.** Arrow keys move to the nearest topic in that direction, so they will work for every structure in Phase 4 without per-structure rules.
- **Copy/paste uses the system clipboard as plain text** (a tab-indented outline). Pasting text we copied ourselves restores full topics (notes, labels, style) from an in-memory copy. That avoids custom clipboard MIME types, which browsers restrict.
- **Main topic connectors** start just inside the central topic's edge, so branches fan out. Phase 5 adds the line styles (straight, elbow, tapered).
- **Other structures** (logic, org, …) currently render as a mind map until Phase 4.
- **The offline queue is in memory** for now (retry with backoff). Phase 10 moves it to IndexedDB, as the spec says.
- **Uploads outlive their topics.** Removing an image or attachment from a topic (or deleting the topic) keeps the file, so undo can bring it back. Unreferenced uploads will be cleaned up in Phase 10.
- **Image sources** are limited to our own `/api/attachments/{id}` or https URLs; there's no `data:` URLs in stored content. Pasted and dropped images are uploaded first.
- **The progress marker uses eighths** (0, 13, 25, …, 100%) so the pie glyphs stay readable. Exact percentages live in the task's progress field.
- **Exclusive marker groups**: priority, progress, flags, stars, arrows and smileys allow one per topic; people and symbols can stack.
- **Labels are per-sheet strings** ("reusable across the map" = suggestions from labels already used). There's no separate label table.
- **Comments have no author** yet (single-user app); each has an id, text and timestamp. Sharing in Phase 9 can add authors.
- **Sheet links** (`hyperlink.kind = "sheet"`) are accepted by the model but not offered in the UI until multiple sheets arrive in Phase 7.
- **Style tab is basic** (colours, text, border width, wrap width); shapes, line styles and themes come in Phase 5.
- **Notes preview** is sanitised with DOMPurify on display, even though notes come from our own editor.

## Phase 4 — All structures ✅

- **Layout engine** rebuilt around composable blocks (`layout/block.ts`, `engine.ts`, `path.ts`): each structure lays out a subtree in local coordinates and the parent moves it as one unit, so any branch can use its own `structureOverride` (also inside table and matrix cells).
- **One file per structure:** `mindmap.ts`, `logic.ts`, `org.ts`, `tree.ts`, `brace.ts`, `timeline.ts`, `fishbone.ts`, `matrix.ts`, `treeTable.ts`; `catalog.ts` lists the choices and variants.
- **Connectors** carry a kind: `branch`, `spine` (timeline and fishbone axes) or `grid` (matrix and table lines), drawn with different weights.
- **Canvas:** collapse toggles sit on the side children grow from (incl. up/down); drop targets use the sibling axis (left/right edges in org charts and timelines), with a vertical drop line there.
- **Floating topics:** drag a topic onto empty canvas to detach it; drag a floating topic to move it, or onto a topic to attach it.
- **Nudging:** Alt+drag, Alt+arrow keys (10 px) or the Position fields in the Structure tab set a topic's `offset`; Alt+0 or "Reset position" clears it.
- **Structure tab:** whole-map structure and variant, "Use its own structure" for the selected branch, and position fields.
- **Tests:** `tests/layout/structures.test.ts` checks every structure/variant for no overlaps, determinism, hidden collapsed branches and valid connectors, plus each structure's geometry, overrides (each structure inside a mind map, nested overrides in table cells) and offsets. `tests/structures.test.tsx` covers detach/attach, offsets, axis-aware drops, nudge undo and the Structure tab. 65 backend + 239 frontend tests pass in Docker; lint is clean; clean rebuild from empty volumes is healthy; checked in a browser on port 8090.

Decisions (simplest option):
- Nudges are applied after packing: a nudged topic moves its subtree, never its siblings, so it can overlap them (that is the point of a manual nudge).
- The central topic always uses the map structure; its own override is ignored.
- Matrix: main topics are row headers; their subtopics fill the row's cells left to right.
- Tree table: a branch with its own structure is drawn inside its cell as one block.
- Timelines alternate branches below/above (horizontal) or right/left (vertical), and push each branch clear of everything already placed.
- Fishbone subtopics are laid out as small logic charts growing towards the tail.
- Floating topics' own children use the map's structure where it makes sense for a single branch (otherwise a logic chart).
- Structure variants are not validated on the server: unknown variants fall back to the default when laid out.
- Pressing Alt+arrow repeatedly on the same selection merges into one undo step (like typing).

## Phase 5 — Connectors & styling ✅

- **Themes** (`frontend/src/themes/`): 8 original families × light/dark = 16 themes, each defining per-level colours and shapes, branch line colour/width/style, background and pattern, a rainbow palette and canvas chrome colours. `resolve.ts` merges theme → rainbow branch colour → the topic's own style; custom fills get readable text automatically. Tests check every theme for text contrast (≥ 3:1 on fills, ≥ 4.5:1 on the background).
- **Map options** (`theme.overrides`, now typed on both sides): canvas mode (match app / light / dark), rainbow branches, background colour, pattern (dots/grid/none), compact layout, sibling and level gaps.
- **Topic styles**: all shapes from the spec (ellipse and diamond topics are sized so their content fits inside), border dash, font family, padding, and branch line style/colour/width. Line styles apply to mind maps and logic charts (tapered branches are filled shapes); the other structures keep their own connector look.
- **Format painter**, copy/paste style and reset style (Style tab and shortcuts).
- **Relationships**: Mod+Shift+R or Insert → Relationship, then click the other topic. Curved arrows with draggable control points (stored relative to each topic, so they follow layout changes), label, colour, width, dash and arrow heads.
- **Boundaries**: a frame around a topic or sibling range and their branches, with a title and rounded/rectangle/wave shapes, fill, border colour and dash.
- **Summaries**: a brace beside a sibling range (or below siblings that sit in a row) leading to a summary topic, which is a normal editable topic that can have its own subtopics.
- **Callouts**: a speech-bubble topic above its host with a tail.
- **Inspector**: new Theme tab; Style tab has shape, border dash, font, padding, branch line and the painter; selecting a relationship or boundary shows its own panel. Toolbar has an Insert menu.
- **Backend**: colours must be `#rgb`/`#rrggbb` and fonts a safe font list (they end up in SVG/CSS), theme overrides are typed, boundary/summary ranges must fit their parent's children, relationships have at most 2 control points.
- **Tests**: 75 backend and 285 frontend tests pass in Docker; lint clean; clean rebuild from empty volumes is healthy; checked in a browser (themes in both modes, rainbow, shapes, tapered lines, all four extras, bending a relationship, everything saved).

Decisions (simplest option):
- Summaries, callouts and boundaries are drawn over the tree's layout without pushing other topics, so in a crowded map they can overlap neighbours. Callouts can be moved with the nudge offset.
- A boundary or summary covers a contiguous range of siblings; selecting topics from different parents shows a message instead.
- Moving or removing topics clamps boundary/summary ranges; a group with no children left is removed (with its summary topic).
- The map's theme id stores the chosen family and mode; with "match app" the other mode of the same family is shown when the app's mode differs.
- Line colour on a main topic colours its whole branch when rainbow branches are on.
- Pasting a style keeps each topic's own manual wrap width.

## Tooling: safe clean-state checks

- Until now each phase's clean-state check ran `docker compose down -v` on the main stack, which wiped the user's accounts and maps every phase. `make verify-clean` now builds and checks a throwaway copy in its own Docker project (`mindforge-verify`, port 8099) and deletes only that copy; `KEEP=1` and `make verify-down` let it be inspected first. Checked that the main stack's users, maps and containers are unchanged after running it.

## Phase 6 — Views ✅

- **View switcher** (Map / Outline / Gantt / Brainstorm) with page-wide shortcuts. View state (current view, drill-down, filter, find) lives in its own store and resets per map; it is not saved in the map. Switching views keeps the map's pan and zoom.
- **Outline view** (`features/views/OutlineView.tsx`): the same document store as the map, so edits sync both ways and share undo. Typing in a row is one undo step per row. Floating topics are listed after the main tree; summaries and callouts are not shown in the outline.
- **Find & replace** (`search.ts`, `FindBar.tsx`): searches titles, labels and notes (plain text, case option); all matches are highlighted on the map and in the outline, Enter jumps to the next one (expanding collapsed branches and leaving a drill-down if needed). Replace works on titles and labels; matches only in notes are found but not rewritten, so rich-text formatting can't be damaged. Searches the current sheet (multiple sheets arrive in Phase 7).
- **Filters**: by marker or label, dimming everything else, with a status chip to clear.
- **Drill-down**: lays out only the chosen branch with its topic in the centre; breadcrumb to go back. Enter on the drilled topic adds a subtopic, so new topics stay in view.
- **Minimap**: bottom-left overview with the visible area; click or drag to move. Preference is remembered in the browser.
- **Zen mode**: hides the top bar, inspector, zoom bar and minimap; requests full screen when the browser allows it.
- **Gantt view**: dated topics in map order; drag bars or ends (one undo step per drag), keyboard nudging, day/week scale, today line, "Schedule a topic".
- **Pitch mode**: slides generated by walking the tree; animated camera (skipped with reduced motion), dimming outside the slide's branch; slide list to reorder, hide or reset, saved in `sheet.pitch.slides` (generated slides aren't saved until edited).
- **Brainstorm board**: new `brainstorm` field on the sheet (ideas and groups; backend validates ids and group references, older sheets load with an empty board). Groups become main branches with their ideas as subtopics in one undo step.
- `MapScene` is a new read-only renderer shared by the canvas and presentation mode (and later the public viewer).
- **Tests**: 81 backend and 320 frontend tests pass in Docker; lint clean; `make verify-clean` passes; checked in a browser on the user's own stack (data kept).

Fixed while testing:
- The top bar overflowed at laptop widths (map title shrank to one letter): view labels now show only on very wide screens.
- Brainstorm cards selected their text instead of dragging; cards now drag with pointer events (works with touch too) and are edited on double-click or Enter.
- ⌘. never reached the page on macOS (browsers treat it as Esc), so zen mode is Mod+Alt+Z.
- The keyboard focus ring drew a thick orange frame around the whole canvas; large surfaces now show a faint inset line.

Decisions (simplest option):
- Find, filters and the Gantt work on the open sheet; Phase 7 extends find to all sheets.
- Brainstorm groups always become new main topics (not merged into existing ones).
- Relationships are not dimmed by filters or slides.

## Phase 7 — Files ✅

- **Multiple sheets**: tabs along the bottom of the editor to switch, add, rename (double-click), duplicate, reorder (drag, or Move left/right) and delete. The open sheet is in the URL (`?sheet=`). Switching sheets first saves the open one and waits for it (`SaveController.settle()`), so edits made just before switching are never lost; if the save can't go through, the sheet stays open with a message.
- **Sheet API**: `POST /maps/{id}/sheets`, `PATCH /sheets/{id}`, `PUT /maps/{id}/sheets/order`, `POST /sheets/{id}/duplicate`, `DELETE /sheets/{id}` (refused for the last sheet; a version is kept first, so a deleted sheet can be restored).
- **Map lifecycle**: star, archive/unarchive, duplicate (all sheets), move to folder, trash, restore, and delete forever (only from the trash; also deletes the map's uploaded files). The trash is emptied lazily: maps trashed more than 30 days ago are deleted when the trash is listed.
- **Folders**: nested folders in the dashboard sidebar (new, subfolder, rename, delete). Deleting a folder moves its maps and subfolders up a level; nothing is deleted. Moves that would put a folder inside itself are refused.
- **Version history** (map menu next to the title): automatic snapshots on save, at most one every 10 minutes of editing (the newest 50 automatic ones are kept), plus named versions you save. Each version holds every sheet; the dialog previews any sheet read-only. Restoring first keeps the current state as a "Before restore" version, then replaces every sheet and bumps the map revision.
- **Templates and skeletons**: the New map dialog has Blank, Skeletons (one empty shape per structure, 9 in all) and Templates (14 original ones: SWOT analysis, project plan, meeting notes, study roadmap, weekly planner, book summary, decision tree, root cause (fishbone), org chart, timeline, brainstorm, learning path, quarterly goals, pros and cons) with drawn previews. **Save as template** (map menu) copies every sheet into your own templates, which you can delete from the gallery.
- **Search**: the dashboard search matches map titles and topic text (titles, labels, notes, by word prefix), and lists matching topics; clicking one opens the map on that sheet with the topic selected. Find in the editor also shows how many matches the map's other sheets have, with a button to jump there.
- **Recent and startup**: a Recent view (maps opened in this browser, newest first) and an "Open my last map when MindForge starts" option.
- **Sheet links**: the Link section now offers "Sheet", and following one opens that sheet.
- **Tests**: 96 backend and 336 frontend tests pass in Docker; lint clean; `make verify-clean` passes; checked in a browser on the user's stack (data kept).

Fixed while testing:
- The template gallery crashed the page: built-in templates were sent without the default `style` on boundaries and relationships. Built-ins now go through the sheet model before being served, a test checks they match saved-sheet form, and a preview that fails to draw now shows an empty box instead of breaking the page.
- `SaveController.flush()` returned at once while a save was running, so it couldn't be awaited; saves now run one pass at a time and `settle()` waits for everything.

Decisions (simplest option):
- Built-in templates and skeletons live in code (`backend/app/services/builtin_templates.py`) with stable ids, not in the `templates` table; only your own templates are rows. The `maps.is_template` column is unused.
- Creating, renaming, reordering, duplicating or deleting a sheet doesn't change the map revision (no sheet's content changes), so it never makes an open editor's next save conflict. Saving content and restoring a version do bump it.
- Dashboard thumbnails are still an icon; real thumbnails come with the PNG export in Phase 8.
- Recent maps and the startup option are stored in the browser, not on the server.
- Templates saved from a map keep its images and attachments by reference, so they show only for you (uploads are owner-only).

## Phase 8 — Import and export ✅

- **Import** (dashboard → Import, into the open folder): `.xmind`, Markdown, OPML, indented plain text and MindForge JSON become a new map. `POST /api/import` returns the map and a plain-words list of what couldn't be brought over, which the dashboard shows before opening the map.
  - **.xmind** (zip with `content.json`): topics (attached, floating, summary and callout topics), notes, labels, markers that have an equivalent (priority, progress, flags, stars, people, smileys, arrows, symbols), web links and links to topics, folded branches, the sheet's and each branch's structure, relationships, boundaries and summaries, one sheet per sheet. Reported as skipped: images, styles and themes, markers with no equivalent, and anything pointing at a missing topic. Older files with only `content.xml` are refused with a hint to export OPML or Markdown instead.
  - **Markdown**: headings and nested (bulleted or numbered) lists become topics; other text becomes the note of the topic above it; `- [x]` items become tasks; a line that is just a link becomes a web link; several `#` headings make one sheet each. Front matter and code fences are handled; images are reported.
  - **OPML**: `text`/`title`, `_note`, and `url` (web links only). **Plain text**: tabs or spaces give the depth; bullets are dropped.
  - Every import is checked exactly like a saved sheet before anything is created. XML is parsed with `defusedxml` (no entity expansion), zip contents are size-capped, and very deep outlines are flattened at 100 levels (reported) instead of failing.
- **Export** (map menu → Export…):
  - This sheet: **PNG** (1×–4×, transparent background option; scale is lowered automatically if the picture would be too large for the browser, with a note), **SVG** (standalone: uploaded images are embedded), **PDF** (fit on one A4 page, or full size tiled across A4 pages), **CSV** (one row per topic, title in its level's column, plus notes, labels, markers and task columns; formula-like cells are escaped), and **Print** (just the map, fitted to the page).
  - Whole map, every sheet, made on the server (`GET /api/maps/{id}/export?format=markdown|opml|text|json`): **Markdown**, **OPML**, **plain text** and **MindForge JSON**. The editor saves first.
- **Thumbnails**: the dashboard shows a picture of each map's first sheet. The editor uploads one (`PUT /api/maps/{id}/thumbnail`, PNG only, ≤ 1 MB) shortly after opening a map that has none, at most every 20 seconds after saves, and when leaving. Deleting a map forever deletes its thumbnail.
- **Tests**: 118 backend (sample files in `backend/tests/samples/`, including a `.xmind` with every supported feature, and round trips of every text format) and 350 frontend tests pass in Docker; lint clean; `make verify-clean` passes. Checked in a browser on the user's stack: imported the sample `.xmind`, exported PNG, PDF and SVG and looked at each, and saw the dashboard thumbnail.

Decisions (simplest option):
- PDFs hold a picture of the map (made at 2×), not vector drawings, and always use light colours so they print well; Print also uses light colours. PNG and SVG use the colours on screen.
- Picture formats export the open sheet; text formats export every sheet. CSV is offered for every structure, not only tree tables.
- In Markdown, OPML and text exports, floating topics come after the main branches as top-level items, and summaries, callouts, boundaries and relationships are left out (JSON keeps everything).
- Equations in exported SVGs use the browser's fonts (KaTeX's fonts aren't embedded), so they can look slightly different in other apps. If a browser refuses to draw equations into a PNG or PDF, they're left out with a note.
- `.xmind` sheets use our default theme; xmind's own styles aren't converted.
- Imported maps get the file's first central topic (or OPML title) as their title.

### After Phase 8: theme choice

- The sun/moon button is now a **Theme** menu (dashboard header and editor top bar) with **System**, **Light** and **Dark**. System is the default and follows the operating system's setting live, without a reload; Light and Dark stay fixed whatever the system does. The choice is saved per browser (`mf-theme` in localStorage) and applied before the first paint, so there's no flash of the wrong colours.
- Before this, the button saved Light or Dark permanently, with no way back to following the system.
- The map canvas follows the app's colours, as before (each map theme has a light and a dark variant).


## Phase 9 — Sharing + AI ✅

- **Share links** (map menu → Share link…): create a read-only link to the whole map, optionally with an expiry (1, 7 or 30 days) and a password, copy it, and turn links off. Turned-off and expired links are counted, not listed.
  - API: `POST /api/maps/{id}/shares`, `GET /api/maps/{id}/shares`, `DELETE /api/shares/{id}` (turns the link off; the row is kept), all owner-only.
  - Tokens are `secrets.token_urlsafe(32)` (43 characters). Passwords are hashed with argon2 like account passwords.
  - Public: `GET /api/public/{token}` returns the map's title and every sheet; `POST /api/public/{token}/unlock` checks the password and sets a 12-hour cookie that works only for that link's path. Unlock attempts are rate-limited per address and link (same limit as login). Revoked, expired, unknown and trashed-map links all get the same 404, so a link's state can't be probed.
  - Viewers don't see topic comments, and images load through `GET /api/public/{token}/attachments/{id}`, which serves only files of the shared map.
- **Public viewer** at `/s/{token}`: no account needed. Pan by dragging (mouse or one finger), wheel to scroll, Ctrl/⌘+wheel or pinch to zoom, zoom buttons and fit-to-screen, tabs to switch sheets, and the Theme menu. Nothing can be edited, selected or collapsed. A protected link asks for its password first.
- **AI assist** (optional): hidden everywhere unless `AI_API_KEY` is set.
  - Backend package `app/ai/`: `AIProvider` interface (`base.py`), the Claude provider (`anthropic_provider.py`, official `anthropic` SDK), and prompts (`prompts.py`). Swapping provider or model means a new class behind the same interface, or `AI_MODEL`.
  - API: `GET /api/ai/status` (signed in; on/off, provider and model) and `POST /api/ai/generate | expand | summarise | convert`, which stream server-sent events: `text` pieces, then `done`, or `error` with a message that's safe to show. Rate-limited per user (`AI_RATE_LIMIT_PER_MINUTE`, default 10). Without a key every AI endpoint returns 404 `ai_disabled`. Inputs are size-capped and replies are cut off at 60,000 characters.
  - Editor: a ✨ **AI assist** menu in the toolbar with **Generate map from a prompt** (under the central topic; a central topic still called "Central Topic" takes the prompt as its title), **Expand topic with ideas** (3, 5 or 8 under the selected topic, given its path and existing subtopics), **Summarise branch into a note** (added after any note the topic already has) and **Convert text to a map** (under the selected topic, or the central topic).
  - Topics appear as each line of the reply arrives, and a summary grows in the note. A pill over the canvas shows the running request with a **Stop** button. Everything one request adds is **one undo step**, however long it takes. If the reply fails part-way, what arrived is kept (one undo removes it) and the reason is shown.
- **Tests**: 136 backend (share links, unlock, revoke/expiry/trash, owner checks, rate limits; AI endpoints with a fake provider: streaming, errors, refusals, limits, validation, sign-in) and 373 frontend tests pass in Docker; lint clean; `make verify-clean` passes. Checked in a browser on the user's stack (demo account): created a password link, opened it, got the wrong-password message, then viewed both sheets, zoomed and panned; turned the link off and saw the viewer say it's no longer available. The AI menu is hidden there because no key is set.

Decisions (simplest option):
- A share link covers the whole map (every sheet), always shows its latest saved state, and is read-only. There's no "can edit" link and no per-sheet link.
- Comments are private to the owner and left out of shared views.
- AI uses Claude (`claude-opus-5-5` unless `AI_MODEL` names another model) at `AI_EFFORT=low` by default, to keep replies quick for an interactive menu; raise it for more careful output. Requests opt in to the API's server-side fallback, which retries on another Claude model if the chosen one declines; a request that is still declined ends with "The AI declined this request."
- The model returns an indented outline, which the browser turns into topics line by line, rather than JSON: it can be shown as it streams, and a broken line costs one topic, not the whole reply. One request adds at most 300 topics.
- `/api/config` (public, from Phase 1) still reports whether AI is on; the editor uses the signed-in `/api/ai/status`, which also names the model.
- **Not tested against the live Claude API**: no key is configured here. The provider code follows the `anthropic` 2.23 SDK's documented streaming API and is type-checked against it; the endpoints are tested end to end with a fake provider.

### After Phase 9: empty trash and dropdown arrows

- **Empty trash**: the Trash page has an **Empty trash** button (greyed out when the trash is empty). One confirmation, then every map in the trash is deleted for good with its sheets, versions, thumbnails and uploaded files (`POST /api/maps/trash/empty`, returns how many were deleted). Rows are deleted first and files after, so a failed delete never loses files of maps that still exist. It asks once because the deletion can't be undone.
- **Dropdown arrows**: native dropdowns (sort order, font, link target, image position, export and share options, Gantt and brainstorm pickers) showed the browser's arrow pressed against the right edge. They now draw their own chevron, inset and vertically centred, the same in every browser and in light and dark mode. Toolbar menu buttons with a small arrow (Insert, Expand/collapse, AI) now keep the arrow next to their icon instead of 8px away.

### More map themes

- 8 new original theme families, each in light and dark (32 themes in all, 16 families): **Lagoon** (teal, oval centre, rainbow), **Sakura** (soft pink, capsules, plain background), **Dusk** (indigo, tapered branches, frameless subtopics), **Canyon** (terracotta, thick tapered branches), **Mint** (fresh green, elbow lines, flat), **Blueprint** (blue on a grid, square boxes, monospace text), **Sketch** (graphite, handwritten font, underlined topics) and **Neon** (magenta and cyan, rainbow).
- They differ in shapes, line style, background pattern and font as well as colour. Every one passes the existing readability test (text contrast on every topic level and on the background).
- Themes live only in the frontend (`frontend/src/themes/themes.ts`); the server accepts any theme id, so no backend change or migration was needed.

### 100 map themes

- 84 more original families, generated in `frontend/src/themes/moreThemes.ts` from a name and an accent colour each (reds through pinks, then neutrals such as Charcoal, Sand and Espresso): 100 families, 200 themes with light and dark. Each takes one of ten "looks" in turn (topic shapes, branch line, background pattern, and for some a serif, monospace or handwritten font), so neighbours differ in more than colour; every third one has rainbow branches on by default. The rainbow palette is spread round the colour wheel from the accent.
- Very dark accents (Navy, Ink, Espresso…) get a lighter accent in their dark version (`darkAccent`), so the central topic doesn't disappear into the dark background. A new test checks this for every dark theme, alongside the existing readability test.
- The Theme tab's list now scrolls inside its own box (about 22rem tall) with an always-visible thin scrollbar, and a search field filters it by name. The map's current theme is scrolled into view when the tab opens.

### 200 map themes in collections

- 100 more original families in five collections of 20 (`frontend/src/themes/collections.ts`), each built on options the classic themes don't use. New theme options in `FamilySpec`: `central: "outline"` (hollow central topic with a 3px accent border), `mainStyle` (`tint`, the old look; `solid`, main topics filled with colour; `outline`, main topics as outlines), `secondary` (a second colour for main topics) and `borderWidth`.
  - **Pastel**: soft accents, light tinted backgrounds, capsules and ovals, some handwritten.
  - **Bold**: solid-filled main topics without borders, thick elbow/tapered lines.
  - **Outline**: outlined central and main topics, some monospace or serif.
  - **Minimal**: muted colours, frameless subtopics, thin straight or elbow lines, no pattern, rainbow off.
  - **Duotone**: central topic in one colour, main topics filled with another (e.g. Sunset: orange and violet).
- Rainbow branches respect the main-topic style: a solid theme fills each main topic with its branch colour (text picked for contrast), an outline theme colours only the border.
- The picker gained collection filters (All, Classic, Pastel, Bold, Outline, Minimal, Duotone) above the scrolling list; the existing 100 families are "Classic".
- Tests: every one of the 400 themes passes the readability test and the "central topic stands out in dark mode" test (outlined centres are checked by their border, in both modes); rainbow on solid and outline themes; filtering by collection in the picker.

## Phase 10 — Hardening ✅

- **Performance**: `tests/layout/performance.test.ts` lays out a 2,011-topic map in every structure under a 400 ms budget (measured 3–35 ms; timeline is the slowest). On the running app with the same map: selecting, adding a subtopic, undo, zoom and pan each take 8–9 ms including the redraw, and the page shows topics 380 ms after a fresh load. The canvas already drew only what's on screen, so it needed no change. The outline view did: typing in it took 350 ms per key on that map, because every row redrew. Rows are now memoized and typing takes about 8 ms.
- **Offline save queue** (`src/lib/offlineQueue.ts`, `src/features/editor/offlineSync.ts`): while saves fail, the open sheet's latest content is written to IndexedDB (at most twice a second) and cleared once a save succeeds. Opening a sheet with a queued copy restores it as one "Restore offline changes" undo step, saved against the revision it was based on, so newer changes from elsewhere raise the conflict dialog instead of being overwritten. Queued copies of other sheets are sent on sign-in and when the browser comes back online; ones the server rejects for good (sheet deleted, invalid) are dropped, conflicts are kept. Without IndexedDB (some private windows) it quietly does nothing and the in-memory retry still works.
- **Error handling**: a catch-all backend handler returns `500 internal_error` in the standard envelope without internals and logs the traceback. The editor's views, inspector and presentation mode each have their own error boundary with **Try again** (cleared when you switch sheet or view); a page whose old code chunks are gone after an update offers **Reload**; unhandled promise rejections are logged and shown once as a toast (at most every 5 s), except aborted requests and API errors already shown where they happened.
- **Upload cleanup**: `app/services/upload_cleanup.py` deletes uploads older than 7 days that no sheet or saved version of their map mentions (rows first, files after). It runs a minute after the backend starts and then daily, and on demand with `make cleanup-uploads` (`python -m app.cli cleanup-uploads --grace-days N`).
- **Backups**: `make restore-db FILE=…` asks for confirmation, stops the backend, runs `pg_restore --clean`, and starts it again. `make backup-db` was already there.
- **End-to-end tests** (`frontend/e2e/`, `make e2e`): 5 Playwright tests in the official Playwright image against a throwaway `mindforge-verify` stack (login rate limit raised only there): sign up, build a map with the keyboard, reload, outline view; offline edits saved after reconnecting; import a Markdown outline; share a link and open it signed out; trash, restore and empty trash. axe checks the dashboard, editor, outline, trash and shared view.
- **Accessibility fixes found by axe**: primary buttons used white text on the brand orange (3.2:1); they now use the darker brand-700 (5.6:1). The sheet bar claimed to be a tab list but also held menu and add buttons; it's now a "Sheets" group whose open sheet is marked current. Read-only drawings (shared link, previews) had tree items with no tree; they're now wrapped in one.
- **Tests**: 143 backend and 1,023 frontend tests pass in Docker, 5 e2e tests pass, lint and type checks are clean, and `make verify-clean` passes. The user's stack was rebuilt with its data intact (2 accounts, 8 maps).

Decisions (simplest option):
- One queued copy per sheet (the latest), not a log of edits; restoring it replaces the sheet in one step.
- Unused uploads get a 7-day grace period so undo and version restore keep working; any mention of the upload's id in a sheet or version keeps it.
- The cleanup runs inside the backend process (one worker), not a separate scheduler container.
- e2e tests run in Chromium only, one worker, with one retry in `make e2e`.

### 300 map themes: five more collections

- 100 more original families in five new collections of 20 (`frontend/src/themes/collections.ts`), 300 families and 600 themes in all:
  - **Nature**: earthy greens, browns and berries (Lichen, Cedar, Fjord…); ovals and capsules, tapered branches, some serif or handwritten.
  - **Retro**: muted vintage colours (Avocado, Jukebox, Typewriter…) on cream paper or a warm dark brown, ruled-line background, serif and typewriter fonts, square boxes, elbow lines, outlined main topics.
  - **Vivid**: saturated colours (Prism, Laser, Quasar…) on a strongly tinted canvas, thick outlined main topics, rainbow branches on, cross pattern.
  - **Contrast**: pure white or black canvas, black or white text, deep colours (Beacon, Anchor, Ledger…), 2.5px main-topic borders and 2px full-strength subtopic borders, no pattern. Meant for projectors, printing and low vision.
  - **Geometric**: diamond central topic, square main topics, straight or elbow lines on a grid or cross pattern, some monospace.
- New options behind them: two background patterns, **lines** (ruled paper) and **cross** (small plus marks), also offered in the Theme tab's pattern picker and accepted by the server; a collection can set its own canvas and text base colours; `subBorderWidth` gives subtopics thicker borders in the full secondary text colour.
- The picker's collection filters now list all eleven collections.
- Tests: all 600 themes pass the readability and dark-mode checks. New: every Contrast theme has a pure white or black canvas, text at least 15:1 on it, AA text on every fill, and thick borders that stand out; each new collection has its own look; the new patterns draw on the canvas, are stored as overrides, and are accepted by the server.


## After Phase 10: account, palette, links, FreeMind, live editing (2026-12-22)

**Built**
- **Account settings** (`/settings`): change name, email (asks for the current password) and password; sign out everywhere; download all maps as a zip of MindForge JSON; delete the account with everything in it (password plus a confirmation tick). Sessions carry a `token_version` (migration `0002`) that a password change or "sign out everywhere" bumps, so older tokens stop working. `make set-password EMAIL=…` resets a forgotten password from the terminal.
- **Command palette** (Mod+P, any page): commands, views, maps and topics (topic search from 2 characters), theme switching, and "Capture …". **Quick capture** posts lines to `POST /api/capture`, which appends them under the root of an **Inbox** map (created when missing) or a chosen map, at most 50 a time.
- **Links between maps**: `[[` autocomplete in the topic editor sets a map link; `GET /maps/{id}/backlinks` (shown as "Linked from" in the Structure tab, with topic/notes/task counts and progress); `GET /labels` and `GET /labels/topics` for labels across maps in the dashboard sidebar.
- **FreeMind / Freeplane `.mm` import** (`backend/app/importers/freemind.py`): text and rich text, folding, notes and details, icons mapped to our markers, Freeplane tags as labels, links (web, mail, topic), and arrow links as relationships. Unknown icons and links are listed as skipped.
- **Smaller additions**: focus sessions (zen mode with a 5–25 minute timer), presentation recording (screen capture plus optional microphone to `.webm`), 24 original stickers for topic images (the server accepts only `/stickers/<name>.svg`), and topic counts and progress in the Structure tab.
- **Live editing** (migration `0003`, table `map_members`):
  - Owners share a map with existing users as **editor** or **viewer** (`/api/maps/{id}/members`; members can leave). `GET /maps?view=shared` lists maps shared with you; `GET /maps/{id}` returns your `role` and the `owner_name`. Shared maps also show up in search and mentions.
  - Members may read sheets, attachments, thumbnails and exports; editors may also save, add, rename, reorder, duplicate and delete sheets and upload files. Map-level changes (rename, star, folders, trash, versions, share links, templates) stay with the owner; members get 404 there, and viewers get 403 `read_only` on edits. Trashed maps stop being shared.
  - WebSocket `/api/maps/{id}/live`: signs in from the session cookie (checking `token_version`), refuses other sites' pages (Origin check), drops floods and oversized messages, and relays presence (sheet, cursor, selection, the topic being edited) after cleaning it. Saves broadcast `saved` (to everyone but the saving tab, named by `X-Live-Client`), sheet changes broadcast `sheets`, and changing or removing someone's access closes their connection.
  - The browser keeps the last copy it synced with the server and does a three-way merge (`frontend/src/features/live/merge.ts`) when someone else saves, and on a 409 before retrying the save. A repair pass then enforces the server's tree rules (one parent each, no cycles, nothing unreachable, extras pointing at real topics).
  - Peers' initials in the top bar, and their cursors and selections drawn on the canvas. Viewers get a "View only" badge and a store that refuses every change.
  - Comments record their author and @mentions (user ids); `GET /api/mentions` lists comments mentioning you, shown on the dashboard's **Mentions** page.

**Decisions (simplest option)**
- Live rooms live in the backend's memory. That's right for the single uvicorn worker this app runs; several workers would need a shared channel such as Postgres `LISTEN/NOTIFY`.
- Merging is per topic and per field, not per character: two people typing in the same title at the same moment end with the last save's text. A deletion on either side wins, but new topics under a deleted branch move to the nearest surviving ancestor rather than being lost.
- Merges happen only when this tab's revision matches its last synced copy. Edits restored from an older revision (offline) still open the "changed elsewhere" dialog instead of merging.
- After someone else's changes are merged in, undo still works on your own steps; a step that no longer fits is repaired, and if it can't be applied at all, the undo history is cleared rather than corrupting the map.
- Sharing is by the email of an existing account; there are no email invitations, because the app has no mail server.
- Files an editor uploads belong to the map's owner (stored under the owner's folder), so they go with the map.

**Tests**: 168 backend and 1,399 frontend tests pass in Docker, plus 6 browser tests, including a new one where two people in separate browsers share a map, see each other, add topics at the same moment, and both topics survive a reload. Lint and type checks are clean, and `make verify-clean` passes. The user's stack was backed up, then rebuilt with its data intact (2 accounts, 8 maps; migrations up to `0003`).

## 0.0.16: version numbers and What's new (2026-12-22)

- Every phase and change now has a version: 0.0.1–0.0.6 for phases 1–6, then one per change (0.0.7 Phase 7 … 0.0.15 live editing), and 0.0.16 for this. The list with notes lives in `frontend/src/features/whatsnew/releases.ts`; its first entry is the app's version.
- **What's new** page (`/whats-new`, account menu, with the version number). A dot on the account menu shows until it has been opened for the current version (remembered per browser).
- The version is set in `frontend/package.json`, `backend/pyproject.toml` and `backend/app/__init__.py`. `/api/health` and `/api/config` return it. `make version-check` (part of `make lint`) and tests on both sides check the numbers match.
- Git tags `v0.0.6`…`v0.0.15` mark past releases. Phases 1–6 were one commit, so there are no separate tags for 0.0.1–0.0.5: `v0.0.6` covers them.
- Tests: 169 backend and 1,404 frontend tests pass in Docker, lint is clean, and the user's stack was rebuilt with its data intact (2 accounts, 8 maps).

## 0.0.17: My tasks, comment threads, notifications, install as an app (2026-12-22)

- **My tasks**: `GET /api/tasks` lists topics with task details across your maps and maps shared with you (soonest due first, undated last, `include_done` optional, at most 500). `PATCH /api/tasks/{sheet_id}/{topic_id}` ticks one done (progress 100) or not, under the same map lock and revision bump as a save, and tells open editors (`saved`), who merge it in. Viewers can't tick. Grouping into Overdue / Today / Next 7 days / Later / No due date uses the browser's local date.
- **Comment threads**: comments gain `replyTo` (the thread's first comment) and `resolved` (on that first comment). A reply to a reply joins the same thread; a reply whose thread is gone shows as a thread of its own; deleting a thread's first comment deletes its replies. Topic badges count open comments only.
- **Notifications** (migration 0004, `notifications` table): a row when someone shares a map with you, and when a save adds a comment that @mentions you (compared with the sheet as stored before the save, so re-saving never notifies twice). Only people who can open the map are notified, never the author. `GET /api/notifications` (latest 50 plus unread count; maps in the trash are hidden), `POST /api/notifications/read` (some or all). The bell refreshes every minute and on focus; it is in the dashboard header and the editor top bar.
- **Install as an app**: `manifest.webmanifest`, PNG icons drawn from the existing logo (192, 512, maskable, Apple touch), and an **Install MindForge** item in the account menu when the browser offers it. A hand-written service worker (`frontend/pwa/sw.js`), written into the build by a small Vite plugin with the build's file list (2.6 MB, woff2 fonts only) and a version stamp. Pages: network first, the cached app shell offline. Built files: cache first. API data (me, config, map list, folders, a map, its sheets, a sheet): network first, last copy offline, at most 80 entries; deleted on a 401, on sign-out, sign-in and account deletion. Production builds only.
- Simplest choices, noted: browsers allow service workers only over https or on localhost, so offline opening and install don't work over plain `http://<ip>`. `make e2e` now runs the browser in the app container's network (`http://localhost`) so the service worker can be tested. The desktop app's built-in browser pane refuses service workers, so that pane can't show it either.
- Quick capture now announces its change to open editors, as saves do.
- Tests: 176 backend, 1,412 frontend, 8 browser tests (new: offline opening, My tasks, the share notification), lint clean, clean install OK. The user's stack was backed up (`backups/mindforge-20261222-124139.dump`), migrated to 0004 and rebuilt with its data intact (2 accounts, 8 maps).

## 0.0.18: a bolder, more colourful look (2026-12-22)

The user asked for a more attractive, modern UI and chose "Bold & colourful", keeping the orange brand.

- **Shared styles** (`tailwind.config.ts`, `index.css`): an orange → rose → magenta `brand-gradient` (and a deeper `brand-gradient-dark`), `card`/`lift`/`glow` shadows, pill-shaped buttons, rounder fields and cards, a warm tinted page background (deep navy in dark mode), and new `.btn-on-brand` and `.menu-item` classes.
- **Typeface**: Plus Jakarta Sans (variable), bundled through `@fontsource-variable/plus-jakarta-sans`, so it's served from this server and works offline. Map topics keep their theme's own fonts.
- **Header**: a gradient band with a white logo tile, a frosted search pill, white icon buttons and a white avatar; the What's new dot is amber and the bell's count is white with rose text so both show on the gradient.
- **Dashboard**: each sidebar view has a coloured icon chip and the current one is a gradient pill; big gradient headings with a map count; map cards are rounder and lift on hover; maps without a thumbnail get a bright gradient tile, its colour picked from the map's id so it stays the same.
- **Sign-in / sign-up**: split screen with a gradient panel, a small decorative map and a headline.
- **Editor**: a gradient strip along the top, the toolbar and view switcher in pill containers, gradient highlights for the current view, sheet and inspector tab, and a gradient Present button; floating pill zoom bar and rounder minimap.
- **Decisions**:
  - White text sits only on the darker end of the orange (`#c42e08`) and on rose/magenta, which all keep 4.5:1 contrast; the axe checks in `make e2e` pass.
  - Field focus stays grey, and keyboard focus rings stay keyboard-only, so clicking still draws no coloured border.
  - The `Logo` component takes `inverse` for use on the gradient, and each logo gets its own gradient id so several on one page don't clash.
- **Checks**: lint clean; 1,412 frontend tests and all 8 browser tests pass; `make verify-clean` passes. Checked in the browser at 1440×900 in light and dark mode: dashboard, editor and sign-up.

## 0.0.19: pick your accent colour (2026-12-22)

The user asked for more colours than orange, chosen by each user.

- Eight accents in `frontend/src/lib/accents.ts`: Ember (the original orange, still the default), Amber, Ruby, Berry, Violet, Ocean, Forest and Graphite.
  - Each accent has a 50–900 scale (Ember's own, the others from Tailwind's colour families) and a three-stop gradient for light and dark mode.
- Tailwind's `brand-*` colours, the brand gradients, the glow shadow, the page background washes, the editor's text-field ring and the logo now read CSS variables. Switching accent changes `data-accent` on `<html>` and nothing else.
- The variables are in `frontend/src/styles/accents.css`, generated from `accents.ts` by `tests/accents.test.ts`. That test fails if the file is out of date; `npx vitest run tests/accents.test.ts -u` rewrites it. The same test checks that white text stays at 4.5:1 or better on every gradient stop, and on `brand-600`/`brand-700` used as text. Where a family's 600 is too light (Ember, Amber, Berry, Forest), the next darker step takes its place.
- **Where to pick:** the Theme menu in the header, below Light/Dark/System, or Settings → Appearance.
- **Saving (simplest choice):** the pick is saved in this browser (`mf-accent` in localStorage), like the light/dark choice, and the pre-paint script in `index.html` applies it before the first paint. It isn't stored on the account, so another browser starts on Ember.
- Map thumbnails without a picture keep their own per-map colours, and map themes are unchanged.
- **Checks:** lint clean; 1,419 frontend tests (new: accent contrast, the generated stylesheet, the store, the Settings picker) and 8 browser tests pass; `make verify-clean` passes. In the browser I tried Ocean (light) and Forest (dark, after a reload) on the dashboard and in the editor.

## 0.0.20: task board, reminders, preferences on the account, embeds (2026-12-22)

- **Task board** (`features/views/board.ts`, `BoardView.tsx`): a fifth editor view (⌘⌥5).
  - Topics with task details sit in To do (0%), Doing (1–99%) or Done (done or 100%).
  - Drag a card, or use its arrow buttons, to move it. Moving to Doing sets 50% unless the task already has progress.
  - "Add a task…" adds a child of the central topic with an empty task.
  - Every move is one undoable edit. Clicking a card opens it on the map.
- **Task reminders**:
  - `services/reminders.py` runs shortly after start and then every hour, by UTC date. It adds a `due` notification for each person who can open the map (owner and members), once per task and due date.
  - Only tasks due in the last 7 days count; done or 100% tasks are skipped, and so are trashed maps and templates.
  - Which due date a reminder was for is kept in the notification's `comment_id` column (`due:YYYY-MM-DD`), so a moved due date reminds again. This reuses the existing column instead of adding one.
  - Off switch: Settings → Notifications, stored as `task_reminders` in the new `users.preferences`.
- **Preferences on the account**:
  - Migration `0005` adds `users.preferences` (JSONB). `PATCH /api/auth/preferences` takes `theme`, `accent` and `task_reminders`, and `/auth/me` returns them.
  - `lib/preferenceSync.ts` applies the account's theme and accent once the user loads, and saves later changes.
  - The browser's copy still applies before first paint, and the account's copy wins when it loads. A browser only sends a choice someone made in it (a key saved in localStorage); defaults are never sent, so a fresh browser can't overwrite another one's choice.
  - The first build of this did send defaults on load. Both local accounts got `system`/`ember` that way and I cleared those two values; any later choice is saved properly.
- **Embeds**:
  - `?embed=1` on a share link shows the map without the header, with a floating link that opens the map in a new tab. The Share dialog's `</>` button copies an `<iframe>`, and `embedCode` escapes the title.
  - nginx lets other sites frame only `/s/` pages, which are served from their own location block, not via an internal redirect, so the header sticks. Every other page sends `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`; before this, pages sent no framing header at all.
  - Password links can't be unlocked inside a third-party frame, because the unlock cookie is SameSite. The embed offers to open the map in a new tab instead.
- **Checks**:
  - Lint is clean. 179 backend tests, 1,431 frontend tests and 8 browser tests pass, and `make verify-clean` passes.
  - New tests cover reminders (due/overdue, once per date, the off switch, trashed maps), preferences, sync, the board (logic and UI) and embeds.
  - Checked in the browser: the Board view on "Styling check", and the framing headers with curl.

## 0.0.21: calendar, teams, change history, slides and administration (2026-12-22)

Migration `0006` adds `teams`, `team_members`, `map_changes`, `maps.team_id`, `folders.team_id`, `users.calendar_token`, `users.is_admin` and `users.disabled_at`.

- **Teams** (`routers/teams.py`, `services/access.py`):
  - Access rules live in one place: `CAN_OPEN_SQL` / `CAN_EDIT_SQL` (owner, member, or team member) and `map_people()`. Search, My tasks, mentions, reminders, notifications and the calendar feed all use them.
  - Decisions: team members are editors; only a map's creator moves it into or out of a team, or trashes it. Personal views leave team maps out; Trash shows all of your own maps. Deleting a team gives maps back to their creators (team folders are deleted, the maps land outside any folder).
  - No notification when someone is added to a team, because notifications are tied to a map. Links and labels still cover only your own maps.
- **Change history** (`services/changes.py`, `routers/changes.py`):
  - Every save (editor, ticking a task, quick capture, calendar moves) stores the topics and sheet parts that changed, before and after. One person's saves to a sheet within five minutes merge into one change; edits that cancel out disappear. The latest 300 per map are kept.
  - Undo works field by field and only where the current value is still what the change left. It then repairs the tree (parents and children agree, no loops, decorations only on existing topics) and validates like any save; if the result is still invalid it answers 409.
  - Found by a test: the stored diff shared objects with the sheet, so later edits changed history. Diffs are deep copies now.
- **Calendar**: `PATCH /api/tasks/{sheet}/{topic}` also takes `due`; a start date moves by the same number of days. The dashboard Calendar is a Monday-first month grid; dates are handled as UTC days so daylight saving can't shift them.
- **Calendar subscription** (`routers/calendar.py`): a 32-byte random token per account, reset or removed from Settings. The feed is RFC 5545 (escaped text, lines folded at 75 octets without splitting characters), all-day events from start (or due) to due, `UID {sheet}-{topic}@mindforge`, and links built from `X-Forwarded-Host`/`Proto`. Disabled accounts' links stop working.
- **Exports** (`exporters/slides.py`): PowerPoint via `python-pptx` (new dependency), 16:9; Mermaid `mindmap` blocks with `#` and `"` as Mermaid entity codes.
- **Administration** (`routers/admin.py`, `pages/AdminPage.tsx`): the first account on a new server becomes administrator; `make admin EMAIL=…` (`python -m app.cli admin`) for others. Disabling sets `disabled_at` and bumps `token_version`; sign-in, refresh, the API, live connections and the calendar feed all refuse disabled accounts. A wrong password still answers "incorrect", so disabling doesn't reveal that an account exists. Administrators can't change their own account from the page. I made the existing owner account an administrator with `make admin`.
- **Checks**:
  - Lint is clean. 196 backend tests, 1,441 frontend tests and 8 browser tests pass, and `make verify-clean` passes.
  - New tests cover teams, change history (merging, undo, undo of an undo, conflicts, repair), due-date moves, the calendar feed, the new exports, administration and the CLI.
  - Checked in the browser on the demo account: moved "Design" a day in the Calendar, found the change in Change history, undid it, and confirmed the due date was back on the 25th.
  - Backed up the database to `backups/mindforge-20261222-145019.dump` before the rebuild; 2 accounts and 8 maps before and after.

## 0.0.22: recurring tasks, team templates, activity, topic links and statistics (2026-12-22)

Migration `0007` adds `templates.team_id` (cascades when the team is deleted).

- **Recurring tasks**:
  - `task.repeat = {every, unit}` (day, week, month, year). Saves now include `repeat: null` on every task.
  - Finishing one (ticking it done or setting progress to 100%) rolls it to the next date at or after today, measured from its due date, so a weekly task finished late skips the weeks it missed. Months and years clamp to the month's last day (31 Jan → 28 Feb). A start date keeps its distance from the due date.
  - The editor rolls by the browser's local date; My tasks and the calendar (server side, `services/recurrence.py`) by the UTC date. They can differ by a day near midnight.
  - The calendar feed adds an `RRULE` (FREQ and INTERVAL).
- **Team templates** (`routers/templates.py`): listing includes templates of teams you're in, with `team_name` and `can_delete`. Creating needs only that you can open the source map (was: own it), and membership of the chosen team. Deleting: whoever saved it, or the team's owners. Nobody is notified about a new team template.
- **Activity** (`GET /api/activity?limit&before&others_only`): changes from `map_changes` on maps you can open (`CAN_OPEN_SQL`), newest first, not trashed maps or templates, described with `changes.describe`. Paged by `updated_at`. Undo stays in the map's Change history.
- **Topic links**: Copy link to topic (⌘⌥K, palette, inspector Link section) copies `/maps/{id}?sheet=…&topic=…`. The existing `?topic=` handling now also pulses the topic (CSS `drop-shadow` animation; a steady glow under reduced motion). Needs clipboard permission, which browsers give on `localhost` and HTTPS.
- **Statistics** (`features/stats`): computed in the browser; the whole-map count fetches the other sheets. Words: letters only, 3+ characters, lower-cased, a fixed English stop-word list (plus "new", "untitled", "topic", "main", "subtopic", "central" from default titles). Word counts include notes.
- **Checks**:
  - Lint is clean. 200 backend tests, 1,450 frontend tests and 8 browser tests pass, and `make verify-clean` passes.
  - New tests cover rolling dates (month ends, missed intervals, start dates), the RRULE, team templates (listing, using, permissions, deleting), activity (visibility, others only, paging), topic links and the highlight, and statistics.
  - Checked in the browser on the demo account: the Activity page, opening a link to "Design" (selected and glowing), and Statistics on "Styling check" (20 topics, word cloud).
  - Backed up the database to `backups/mindforge-20261222-150900.dump` before the rebuild; 2 accounts and 9 maps before and after (the ninth, "Meeting notes", was created from the owner's account earlier today).

## 0.0.23: automatic backups, two-step sign-in and editing by touch (2026-12-22)

Migration `0008` adds `users.totp_secret`, `totp_enabled_at`, `totp_last_step` and `recovery_codes`.

- **Automatic backups** (`ops/backup.sh`, the `backup` service):
  - It runs in its own container with the same Postgres image as the database, because `pg_dump` in the backend image would be another version and its dumps might not restore.
  - Backups go to `./backups/auto` on the host, so they survive `docker compose down -v`. The interval counts from the newest backup and is checked every 10 minutes, rather than running at a fixed hour, because a laptop may be asleep then.
  - Files are readable only by their owner (mode 0600): dumps hold password hashes and two-step secrets.
  - The backend mounts the folder read-only and reports names, sizes and the last error to administrators (`GET /api/admin/backups`).
  - The `mindforge-verify` copy writes to a volume of its own, never to `./backups`.
- **Two-step sign-in** (`services/two_step.py`, `routers/two_step.py`): TOTP with a one-step tolerance; a code can't be used twice. Ten recovery codes, stored as SHA-256. Five wrong codes in five minutes lock that account's codes for a while. Turning it on signs other sessions out.
  - The secret is stored unencrypted in the database. There's no setting to require two-step sign-in for everyone. `make set-password` leaves it on; `make reset-two-step` turns it off.
- **Touch** (`canvas/MapCanvas.tsx`, `features/editor/TouchBar.tsx`): one finger always pans unless it starts on a topic that's already selected, so moving around never rearranges the map. Two fingers pinch. Box selection stays mouse-only. On small screens the inspector starts closed, and opening it isn't remembered; the minimap is hidden. Below 1280px the editor's top bar has two rows; before, its buttons squeezed the map's title to nothing at 1024px.
- **Checks**:
  - Lint is clean. 208 backend tests, 1,457 frontend tests and 11 browser tests pass, and the clean-build check passes. The new browser tests build a map by touch at a phone's size and go through two-step sign-in, including a recovery code.
  - On the throwaway copy: made real backups, checked that the oldest beyond 14 are removed and unrelated files are kept, restored a dump into a new database with identical content, restored the uploads archive, and confirmed a failed backup is reported and leaves the older ones alone.

## 0.0.24: linked tasks, custom fields, table view, Word, sharper PDFs, study mode, voice notes, web clipper and passkeys (2026-12-22)

Migration `0009` adds `passkeys`. The sheet format gained optional parts (`task.after`, `topic.fields`, `sheet.fields`), so `schemaVersion` stays 1.

- **Linked tasks** (`store/taskLinks.ts`): "finish to start" only, within one sheet. Links to deleted topics are kept and ignored, so undo restores them. The editor refuses loops; two people can still make one at the same moment, and everything tolerates it. Moving a task never pulls others earlier, never moves done tasks, and counts calendar days (no weekends). Pushing happens only in the Gantt, not when a date is typed elsewhere.
- **Custom fields** (`store/fieldOps.ts`): up to 30 per sheet. Totals are worked out, never stored. A total is the topic's own number plus everything under it; the table's bottom row adds each row's own value once.
- **Table view**: draws 200 rows at a time.
- **Word** (`exporters/word.py`, `python-docx`): WebP pictures become PNG. Relationships, boundaries and other drawing extras are left out.
- **PDF** (`io/vectorPdf.ts`, `svg2pdf.js`): uses PDF's built-in Helvetica, Times and Courier instead of embedding fonts, so the lettering differs slightly from the screen. Text those fonts lack (for example Tamil, ₹ or emoji) and equations are drawn as pictures and can't be searched; the export says so. If drawing fails, it falls back to the old picture PDF.
- **Study mode** (`features/study`): progress is per person, so it lives in the browser (`localStorage`), not in the shared map.
- **Voice notes**: ordinary attachments. Attachments answer single `Range` requests now, which Safari needs to play sound. They don't play on share links.
- **Web clipper**: a bookmark rather than an extension, so there's nothing to install. The clip travels after the `#` of `/clip`, so it never reaches server logs. Signing in now keeps the whole address you came for.
- **Passkeys** (`services/passkeys.py`, `webauthn`): user verification is required, so signing in with one skips the two-step code. Challenges are kept in memory for one backend process and work once. Changing the password leaves passkeys in place.
- **Fixed along the way**:
  - Equations were missing from PNG and PDF exports in Chrome, which won't return a picture of a `blob:` SVG containing HTML. Pictures are now made from `data:` addresses, with the equation fonts written in (`io/equationCss.ts`). SVG exports carry those fonts too.
  - The Gantt's small grey text and its bars were too faint for WCAG AA.
  - After signing in you now return to the exact page you came for.
- **Checks**:
  - Lint is clean; server, frontend and browser tests pass, and so does a build from empty volumes. New browser tests cover the table, linked tasks, PDF and Word export, study mode, a voice note (with a pretend microphone), the clipper and passkeys (with a virtual authenticator).
  - Compared an exported PDF, PNG and Word file of a map with fields, a boundary, a relationship, an equation, Tamil and emoji by eye.
  - Not tested: real fingerprint or face readers, Safari and Firefox, and dragging the clipper button to a real bookmarks bar.

## 0.0.25: security updates, newer tools, search inside attachments, workload and GitHub checks (2026-12-29)

Migration `0010` adds `attachment_texts`. The sheet format is unchanged.

- **Security updates**: jsPDF 3 → 4 and React Router 6 → 7 (now the single `react-router` package). `npm audit` finds nothing.
  - Pillow 13.0.0 (pulled in by `python-pptx`) has a known crash in `ImageMath`, not fixed upstream yet. The app only opens pictures with Pillow, so the audit skips that one entry; the reason is in `.github/workflows/security.yml`.
- **Newer tools**: React 19, Vite 8, Vitest 5, Tailwind 4, TypeScript 6, ESLint 10, Immer 11, lucide 1.
  - TypeScript stays below 6.1 because `typescript-eslint` doesn't support 7 yet.
  - Tailwind 4 is set up in `src/index.css` (`@theme`, `@utility`) and runs as a Vite plugin; `tailwind.config.ts`, PostCSS and autoprefixer are gone. Its upgrade tool also rewrote ordinary words such as the topic shape `"rounded"`, which is stored in saved maps; those edits were found by diffing every changed word and undone.
  - Tailwind 4 changed its palette. The accents' original colours are kept in `tests/accentScales.ts`, so `accents.css` didn't change.
  - Three ESLint rules that only matter to the React Compiler are off, because the app doesn't use it.
- **Search inside attachments** (`services/file_text.py`, `services/attachment_index.py`): `pypdf` for PDFs; the Office and OpenDocument formats are read straight from their XML with `defusedxml`. Reading has limits on unpacked size, pages, time and text kept, and happens in a thread, one file at a time.
  - Results come through the topic the file hangs on, so a file removed from its topic (but kept for undo) isn't found. No text recognition for scanned pages.
- **Workload** (`features/dashboard/Workload.tsx`): counts tasks, because tasks have no effort estimate. `GET /tasks` takes `team_id`, and `PATCH /tasks/...` can change the assignee.
- **GitHub** (`.github/`): checks on every push, a weekly security check and monthly grouped updates.
- **Checks**: lint is clean; 226 backend, 1,497 frontend and 18 browser tests pass, on a build from empty volumes. The workflow files pass `actionlint`, but they first run once pushed.

## 0.0.26: package updates (2026-12-29)

The first Dependabot pull requests, reviewed and applied together.

- React Router 8 and Plus Jakarta Sans 6 needed no code changes.
- SQLAlchemy 2.1 writes the type of a one-entity query as `Select[Map]`, not `Select[tuple[Map]]` (`routers/maps.py`). The lowest allowed version is now 2.1.10, because the new type notes fail the check on 2.0.
- `@types/node` stays on 22 to match the Node version the app is built with; Dependabot skips its major versions.
