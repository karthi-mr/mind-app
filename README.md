# MindForge

A self-hosted mind-mapping and brainstorming app: React + TypeScript, FastAPI, PostgreSQL. Everything runs with Docker Compose.

> Status: **all 10 phases are done**: accounts and a dashboard with folders, archive and trash; a keyboard-first mind map editor with undo, autosave and an offline save queue; topic content (notes, labels, markers, images, links, attachments, equations, comments, tasks); nine structures; 600 themes and full styling with relationships, boundaries, summaries and callouts; outline, Gantt, task board, brainstorm and presentation views; multiple sheets, version history and templates; import and export; read-only share links; optional AI assist. See [PROGRESS.md](PROGRESS.md).

## Quick start

Requirements: Docker with Compose v2.24+, and `make`.

```bash
make up
```

`make up` creates `.env` from `.env.example` (with a random `JWT_SECRET`) if it's missing, then builds and starts the stack. Open **http://localhost:8080**, create an account, and you land on the dashboard.

Using plain Compose instead:

```bash
cp .env.example .env   # then edit JWT_SECRET and POSTGRES_PASSWORD
docker compose up --build
```

If port 8080 is taken, set `APP_PORT` in `.env` (or run `APP_PORT=8090 make up`).

Want a demo account? Run `make seed`, then sign in as `demo@example.com` / `demo-password`.

## Make targets

| Target | What it does |
| --- | --- |
| `make up` | Build and start production (nginx + uvicorn + Postgres) in the background |
| `make dev` | Dev stack: Vite HMR on :5173 (also on `APP_PORT`), uvicorn `--reload` on :8000, Postgres on :5432, source bind-mounted. Frontend dependencies reinstall automatically when `package-lock.json` changes |
| `make down` | Stop containers (data volumes are kept) |
| `make logs` | Follow logs |
| `make migrate` | `alembic upgrade head` (also runs automatically whenever the backend starts) |
| `make test` | Backend pytest (separate `mindforge_test` database) + frontend Vitest, all in Docker |
| `make lint` | Version check, ruff + ruff format + mypy (strict), and eslint + prettier + tsc |
| `make version-check` | Check the frontend and backend carry the same version number |
| `make seed` | Create the demo user and a sample map |
| `make backup-db` | `pg_dump` (custom format) into `./backups/` |
| `make restore-db FILE=backups/<name>.dump` | Replace the database with a backup. Asks you to type `restore` first, because it overwrites every account and map |
| `make backup-now` | Make an automatic-style backup (database and uploads) in `./backups/auto` right now |
| `make restore-uploads FILE=backups/auto/uploads-<time>.tar.gz` | Put uploaded files back from a backup; files added since then are left alone |
| `make set-password EMAIL=you@example.com` | Set a new password for an account from the terminal (for a forgotten password; there's no email reset). It asks for the password twice and signs that account out everywhere |
| `make reset-two-step EMAIL=you@example.com` | Turn two-step sign-in off for someone who lost both their phone and their recovery codes |
| `make admin EMAIL=you@example.com` | Make an account an administrator (`REVOKE=1` takes it away). The first account on a new server is one already |
| `make cleanup-uploads` | Delete uploads no sheet or saved version refers to and that are older than 7 days (this also runs by itself once a day) |
| `make e2e` | Browser tests (Playwright + axe accessibility checks) in the Playwright Docker image, against a separate empty copy of the app on `VERIFY_PORT`; your data is never touched. Reports go to `frontend/e2e/playwright-report/` |
| `make audit` | Look for packages with known security holes, frontend and backend (GitHub does this every week too) |
| `make verify-clean` | Build a separate, empty copy of the app (Docker project `mindforge-verify`, port `VERIFY_PORT`, default 8099), check it starts and answers, then delete it. Your own stack and its data are never touched. `KEEP=1` leaves it running to look at; `make verify-down` removes it |

> `docker compose down -v` deletes the database and uploads volumes, which means every account and map. Use `make down` to stop the app, and `make verify-clean` to test a fresh install.

## Backups

The `backup` service ([ops/backup.sh](ops/backup.sh)) saves the database and every uploaded file to `./backups/auto` once a day, and shortly after the app first starts. A computer that was off or asleep catches up when it's back. Each backup is a pair with the same UTC time: `mindforge-<time>.dump` and `uploads-<time>.tar.gz`. A dump has to pass a check before it counts, and the oldest ones beyond 14 are deleted only after a new one succeeds. Change how often and how many with `BACKUP_EVERY_HOURS` (0 turns it off) and `BACKUP_KEEP`.

Administrators see the latest backup, and any problem, on the Administration page. `docker compose logs backup` has the details.

The folder is on your disk, not in a Docker volume, so it survives even `docker compose down -v`. It doesn't survive losing the disk: copy `backups/` somewhere else now and then, and keep the copy private, because it holds everyone's maps, password hashes and two-step secrets.

To restore: `make restore-db FILE=backups/auto/mindforge-<time>.dump` (it asks first, stops the backend, restores, and starts it again), then `make restore-uploads FILE=backups/auto/uploads-<time>.tar.gz` for the files. Dumps made by hand with `make backup-db` go to `./backups` and are never deleted automatically.

## Architecture

```
browser ──► frontend (nginx :80, host APP_PORT)
              ├── /        → built React SPA
              └── /api/*   → backend (uvicorn :8000) ──► db (postgres:16, volume db-data)
                                   └── uploads volume at /data/uploads
backup (daily pg_dump + uploads archive) ──► ./backups/auto on the host
```

- API docs (OpenAPI): http://localhost:8080/api/docs
- Health: `GET /api/health` (liveness + db check)
- Auth: email + password (argon2), with JWT access and refresh tokens in httpOnly cookies (`mf_access` on `/api`, `mf_refresh` on `/api/auth`). The frontend refreshes silently on a 401. Optional two-step sign-in adds a TOTP code (RFC 6238) or a recovery code.
- Errors always look like `{"error": {"code", "message", "details"}}`.
- Logs are structured JSON on stdout.

### Layout

```
backend/    FastAPI app (app/), Alembic migrations, pytest suite
frontend/   Vite + React app (src/), Vitest suite (tests/), nginx.conf
ops/        backup script
docker-compose.yml       production stack
docker-compose.dev.yml   development override
```

## Configuration

Every setting is in [.env.example](.env.example). The important ones:

| Variable | Purpose |
| --- | --- |
| `APP_PORT` / `APP_BIND` | Host port and interface (default `127.0.0.1:8080`) |
| `POSTGRES_*` | Database credentials and names |
| `JWT_SECRET` | Signing key for tokens. Required, at least 16 characters |
| `COOKIE_SECURE` | Set to `true` when serving over HTTPS |
| `CORS_ORIGINS` | Comma-separated allowed origins |
| `MAX_UPLOAD_MB` | Upload size limit (used from Phase 3) |
| `BACKUP_EVERY_HOURS` / `BACKUP_KEEP` | How often to back up (default 24; 0 is off) and how many to keep (default 14) |
| `AI_API_KEY` | Optional Anthropic API key. AI assist stays hidden while it is empty |
| `AI_MODEL` | Claude model for AI assist (default `claude-opus-5-5`) |
| `AI_EFFORT` | How much the model thinks: `low` (default, quickest), `medium`, `high`, `xhigh` or `max` |
| `AI_RATE_LIMIT_PER_MINUTE` | AI requests allowed per user per minute (default 10) |

## Screenshots

_Placeholders: add your own captures to `docs/screenshots/`._

| | |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard.png) | ![Mind map editor](docs/screenshots/editor.png) |
| Dashboard: grid and list views, folders, search | Editor with the inspector open |
| ![Outline view](docs/screenshots/outline.png) | ![Theme picker](docs/screenshots/themes.png) |
| Outline view | Theme picker with collections |

## Versions

The app uses the Plus Jakarta Sans typeface, bundled with the frontend so it needs no outside requests, and follows your system's light or dark mode unless you pick one in the Theme menu. The same menu (or Settings → Appearance) sets the accent colour, from eight: Ember (the default orange), Amber, Ruby, Berry, Violet, Ocean, Forest and Graphite. Both choices are saved in your browser and on your account, so they follow you to other browsers; a browser where you never picked anything uses the account's choice and doesn't overwrite it.

Every change gets a new version number: `0.0.1` to `0.0.6` were build phases 1–6, and each change since has its own (the current version is the first entry in `frontend/src/features/whatsnew/releases.ts`). In the app, account menu → **What's new** lists every version and what it brought, and a dot on the account menu marks a version you haven't looked at yet. `GET /api/health` and `/api/config` report the server's version.

Releases are tagged in git as `v0.0.6`, `v0.0.7` and so on. Phases 1–6 were committed together, so `v0.0.6` covers versions 0.0.1 to 0.0.6.

Releasing a change:

1. Bump the last number in `frontend/package.json` (and the two matching `version` fields at the top of `frontend/package-lock.json`), `backend/pyproject.toml` and `backend/app/__init__.py`.
2. Add an entry at the top of `frontend/src/features/whatsnew/releases.ts`.
3. `make lint` and `make test` check the numbers match; after committing, tag it: `git tag -a v0.0.N -m "MindForge 0.0.N: …"`.

## Saving and working offline

Changes save 1.5 s after you stop typing; the status in the top bar says where things stand. If the server can't be reached the status reads **Offline – changes queued**: the latest state of the open sheet is kept in the browser (IndexedDB) and retried with backoff, and again as soon as the browser is back online. If the tab is closed first, the queued copy is restored the next time you open that sheet, as one undo step, with a note saying so. If someone else saved the sheet in the meantime, the usual "changed elsewhere" dialog lets you keep yours or reload theirs. Copies queued for other sheets are sent when you next sign in.

While other people have the map open (see **Working together**), saves go out sooner (0.4 s) and their saves are merged into yours as they happen, so that dialog only appears when a merge isn't safe, such as offline edits restored from an older copy.

## Install as an app

In Chrome or Edge, account menu → **Install MindForge** (or the install icon in the address bar) gives MindForge its own window and icon; the app's shortcuts jump to My tasks and Mentions. A service worker keeps the app's files, and the maps you've opened recently (your map list, each map and its sheets, up to 80 recent items), so they open without a connection; edits made then are queued and saved as described above. Signing out, or signing in as someone else, deletes those copies.

Browsers only allow this over **https** or on **localhost**: `http://localhost:8090` works, but opening the app from another machine by plain `http://<ip-address>` does not (put it behind https for that). The service worker is only used in production builds (`make up`), not by `make dev`.

## When something goes wrong

- A problem in one part of the editor (a view, the inspector, presentation mode) shows a small panel with **Try again** there; the rest of the editor keeps working and saving.
- After an update, an open page that can't load part of the new version offers **Reload**.
- Unexpected server errors return `500` with the usual `{"error": {...}}` body and no internal details; the full error is in `make logs`.

## Tests

- `make test`: backend pytest and frontend Vitest (unit and component tests, including layout benchmarks on a 2,000-topic map for every structure).
- `make e2e`: Playwright in Chromium, covering sign-up, building a map with the keyboard, reload, the outline view, offline edits, opening a map offline through the service worker, My tasks, import, share links, trash/restore/empty trash, and two people editing one map at the same time (with the share notification), editing by touch on a phone-sized screen, two-step sign-in, passkeys, the table and linked tasks, PDF and Word export, study mode, voice notes, the web clipper, search inside attachments and the workload page, with axe accessibility checks (WCAG 2 A/AA; serious and critical issues fail the run).

On GitHub (`.github/`):

- **Checks** runs lint, type checks, the unit tests and the browser tests on every push to `main` and every pull request. When a browser test fails, its report is attached to the run.
- **Security** looks for packages with known security holes every Monday and whenever the packages change.
- **Dependabot** opens a few grouped pull requests a month with newer versions.

## Phones and tablets

- One finger moves around the map, wherever it starts; two fingers zoom. Tap a topic to select it, tap it twice to edit it, and drag a topic that's **already selected** to move it.
- The bar along the bottom (on small screens, or when the main pointer is a finger) adds a subtopic or topic, edits, folds, deletes, undoes, redoes and opens the topic's details.
- On a phone the inspector slides up from the bottom and starts closed, the editor's buttons are in a second row that scrolls sideways (windows up to 1280 pixels wide get the second row too), and the dashboard's sidebar is behind **Menu**. The minimap is hidden there.
- To open the app from your phone, set `APP_BIND=0.0.0.0` and use your computer's address on the same network. For anything beyond a network you trust, put it behind https with `COOKIE_SECURE=true`.

## Keyboard shortcuts

Click the canvas (or open a map) so it has focus. "Mod" means ⌘ on macOS and Ctrl elsewhere. The editor's keyboard button lists these too.

| Keys | Action |
| --- | --- |
| `Tab` / `Insert` | Add subtopic |
| `Enter` | Add topic after |
| `Shift+Enter` | Add topic before |
| `Mod+Enter` | Insert parent topic |
| `Shift+Tab` | Move up a level |
| `Delete` / `Backspace` | Delete topic(s) |
| `F2`, double-click, or start typing | Edit text (`Enter` saves, `Shift+Enter` new line, `Esc` cancels, `Tab` saves and adds a subtopic) |
| `Space` | Collapse / expand |
| Arrow keys | Move to the nearest topic in that direction |
| `Mod+Z` / `Mod+Shift+Z` (or `Mod+Y`) | Undo / redo (200 steps) |
| `Mod+C` / `Mod+X` / `Mod+V` | Copy / cut / paste. Pasted text lines become topics; indentation and Markdown bullets/headings set the nesting |
| `Mod+D` | Duplicate |
| `Mod+A` / `Esc` | Select all / clear selection |
| `Mod+=` / `Mod+-` / `Mod+0` | Zoom in / out / 100% |
| `Mod+Shift+1` / `Mod+Shift+2` | Fit to screen / centre on the central topic |
| Shift- or Mod-click, drag on empty canvas | Multi-select |
| Drag a topic | Drop on a topic to make it a child, or on its edge to place it before/after (top/bottom, or left/right where siblings sit in a row) |
| Drag a topic onto empty canvas | Detach it as a floating topic (drag a floating topic to move it, or onto a topic to attach it) |
| Alt+drag, `Alt+Arrow` | Nudge a topic away from its automatic position |
| `Alt+0` | Reset a nudged topic |
| `Mod+Shift+R` | Add a relationship from the selected topic (then click the other topic; Esc cancels) |
| `Mod+Shift+B` | Add a boundary around the selected topic(s) |
| `Mod+Shift+]` | Add a summary for the selected sibling topics |
| `Mod+Shift+L` | Add a callout to the selected topic |
| `Mod+Alt+C` / `Mod+Alt+V` | Copy / paste a topic's style |
| `Mod+Alt+R` | Reset the selected topics' style |
| `F6` or `Mod+Alt+D` / `Shift+F6` or `Mod+Alt+U` | Drill down into the selected branch / back up a level |
| `Mod+F` | Find & replace (Enter / Shift+Enter: next / previous) |
| `Mod+Alt+1` … `Mod+Alt+6` | Map, Outline, Gantt, Brainstorm, Board, Table view |
| `Mod+Alt+S` | Study the selected branch as flashcards |
| `Mod+Alt+K` | Copy a link to the selected topic; opening the link zooms to it and makes it glow |
| `Mod+Alt+Z` | Zen mode (Esc also leaves) |
| `F5` or `Mod+Shift+P` | Present (←/→ or Space: slides, L: slide list, Esc: end) |
| Space+drag, middle-drag, scroll | Pan |
| Mod+scroll, pinch | Zoom (25%–400%) |
| `Mod+P` | Command palette: run any command, open a map, jump to a topic, or capture an idea (works on every page) |
| `[[` while editing a topic | Link the topic to another map (pick one from the list) |
| `@` in a comment | Mention someone the map is shared with |
| `Mod+I` | Show / hide the inspector panel |
| `Mod+Alt+N` | Edit the topic's notes |
| `Mod+K` | Add or edit the topic's link |
| Paste or drop a file | Add it to the topic: the first image becomes the topic image, other files become attachments |
| Click an icon on a topic | Open its notes, link, attachments, task or comments (hover the notes icon for a preview) |

## Files

- **Dashboard**: All maps, Recent, Starred, Archived and Trash, plus nested **folders** in the sidebar. Each map's ⋯ menu can rename, duplicate, star, move to a folder, archive or move it to the trash; from the trash you can restore it or delete it forever, or use **Empty trash** to delete everything in it at once. Maps stay in the trash for 30 days.
- **Search** matches map titles and the text of every topic, and lists matching topics; click one to open it.
- **New map**: blank, from a **skeleton** (an empty shape of any structure) or from one of 14 **templates**. In a map, the menu next to the title has **Save as template**; anyone who can open a map can save it as a template.
- **Team templates**: in Save as template, **Who can use it** → *Everyone in &lt;team&gt;* shares the template with that team. The gallery lists team templates under **Team: &lt;name&gt;**. The person who saved one, or the team's owners, can delete it; leaving the team takes it out of your gallery.
- **Activity** (dashboard sidebar): recent changes across your maps, maps shared with you and your teams' maps, grouped by day, with who made each and a link to the map. Tick **Only other people's changes** to hide your own. Undo stays in each map's Change history.
- **Statistics** (menu next to the title → Statistics…): topics, words, levels, notes, tasks done, comments, images and links for this sheet or the whole map; its labels; and a word cloud of its most-used words (common words like "the" left out). Click a word to look for it with Find.
- **Sheets**: tabs at the bottom of the editor. Click to switch, double-click to rename, drag to reorder; the ⌃ menu on a tab duplicates, moves or deletes it.
- **Teams** (dashboard sidebar → Teams → +): a shared space with its own maps and folders. Everyone in a team can open and edit its maps; its owners add people by the email of their MindForge account, change roles, rename or delete the team. Move one of your maps into a team (or back to My maps) from its ⋯ menu; only the person who made a map moves or trashes it. Deleting a team gives each map back to whoever made it.
- **Change history** (menu next to the title → Change history…): who changed what and when. One person's saves to a sheet within five minutes show as one change. **Undo** on a change puts back what it did wherever nobody has changed the same thing since: topics it added are removed (anything added under them later moves up a level), topics it removed come back, and edited fields return to their old value. The undo itself is listed, so it can be undone too. Kept: the latest 300 changes per map.
- **Version history** (menu next to the title): a snapshot is kept automatically every 10 minutes while you edit, and **Save version** keeps a named one. Preview any version and restore it; the state before a restore is kept as a version too.
- Tick **Open my last map when MindForge starts** in the dashboard sidebar to go straight back to your last map.
- **Quick capture** (lightbulb in the header, or "Capture …" in the command palette): jot down ideas, one per line, without opening a map. They land as topics in a map called **Inbox** (created the first time), or in a map you pick.
- **Links between maps**: type `[[` while editing a topic and pick a map to link to it. A map's Structure tab lists the maps that link to it (**Linked from**), and counts its topics, notes, tasks and overall task progress, for the sheet or the selected branch.
- **Labels across maps**: the dashboard sidebar lists your labels; click one to see every topic that has it, in every map.
- **Two-step sign-in** (Settings → Two-step sign-in): scan a QR code with an authenticator app, and signing in then needs its 6-digit code as well as the password. You get ten recovery codes, each usable once; make new ones or turn it off there with your password and a code. Turning it on signs you out on your other devices. After five wrong codes, that account's codes are refused for five minutes. Codes depend on the time, so the server's clock has to be right.
- **Passkeys** (Settings → Passkeys): sign in with a fingerprint, face or device PIN. They need `localhost` or https with a site name (not an IP address), and belong to the address they were made at. The device checks it's you, so no two-step code is asked. Changing your password doesn't remove them. Behind a reverse proxy, pass `X-Forwarded-Host` and `X-Forwarded-Proto`.
- **Web clipper** (Settings → Web clipper): drag the button to your bookmarks bar. On any page, click it to save the page's title, link and selected text as a topic in the map you choose.
- **Settings** (account menu, top right): change your name, email and password, sign out on every device, download all your maps as a zip of MindForge JSON files, or delete your account and everything in it.

## Import and export

- **Import** (dashboard sidebar): `.xmind`, FreeMind / Freeplane (`.mm`), Markdown (`.md`), OPML, indented text (`.txt`) or MindForge JSON become a new map in the open folder. Anything that couldn't be brought over (for example images or styles from `.xmind`) is listed before the map opens. Files up to `MAX_UPLOAD_MB`.
- **Export** (menu next to the map title → Export…):
  - this sheet as PNG (scale and transparent background), SVG, PDF (one page or full size over several pages, with real shapes and searchable text; equations, and text in scripts PDF's built-in fonts lack, such as Tamil or emoji, are drawn as pictures), CSV, or print;
  - the whole map as **Word** (headings, notes, pictures, equations as their LaTeX text, and tables of tasks and fields), Markdown, OPML, plain text, MindForge JSON (re-importable, keeps everything), **PowerPoint** (a title slide, then one 16:9 slide per main branch with its subtopics as bullets and its note as speaker notes; long branches continue on "(cont.)" slides) or **Mermaid** (a `.mermaid.md` file with one `mindmap` diagram per sheet, which GitHub, GitLab, Obsidian and Notion draw).
- Dashboard cards show a thumbnail of each map's first sheet once the map has been opened.

## Sharing

Map menu (next to the title) → **Share link…** makes a read-only link to the whole map. You can give it an expiry and a password, and turn it off at any time. Anyone with the link can open `/s/<token>` without an account, pan, zoom and switch sheets, but not edit. Comments aren't shown to them. Behind a reverse proxy, serve the app over HTTPS and set `COOKIE_SECURE=true` so password unlocks use secure cookies.

**Embedding**: the `</>` button next to a link copies an `<iframe>` for another web page. The embed opens `/s/<token>?embed=1`, which shows only the map with a link to open it in MindForge. Only `/s/` pages may be framed by other sites (`Content-Security-Policy: frame-ancestors *`); the rest of the app sends `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`. Password-protected links can't be unlocked inside an embed (browsers don't send the unlock cookie to third-party frames), so the embed offers to open the map in a new tab instead.

## Working together

- **Share with people** (map menu next to the title): add someone by the email of their MindForge account, as **Can edit** or **Can view**. The map then appears in their dashboard under **Shared with me**. The owner can change someone's access or remove them; anyone can leave a map shared with them.
- **Live editing**: everyone with the map open sees who else is there (coloured initials in the top bar), their cursors and the topics they have selected. Changes are merged as people save: different topics, and different properties of the same topic, combine; when two people change the same thing, each keeps their own until the next save brings them in line. A topic deleted by one person takes its subtopics with it, except ones someone else has just added, which move up to the nearest topic still there.
- **View only**: viewers can look around, switch sheets, export and read comments, but not change anything.
- **Comments and threads**: reply to a comment to start a thread; **Resolve** folds a settled thread away (**Show resolved** brings it back, **Reopen** reopens it). The count on a topic counts only open comments. Deleting a thread's first comment deletes its replies.
- **Notifications**: the bell in the header lists comments that @mention you and maps newly shared with you, newest first, with an unread count; opening one takes you to the map (and the topic, for a mention). People are only notified about maps they can open, and never about their own comments. **Task reminders** also land here: once per task and due date, everyone who can open a map hears when one of its tasks is due today or overdue (tasks due in the last 7 days; done or 100% tasks are skipped). The server checks every hour, by UTC date. Turn reminders off under Settings → Notifications.
- **My tasks** (dashboard sidebar, or ⌘P → My tasks): every topic with task details across your maps and maps shared with you, grouped into Overdue, Today, Next 7 days, Later and No due date. Ticking one saves it to its map at once, and anyone with that map open sees it. Tasks on maps you can only view can't be ticked.
- **Recurring tasks**: in a topic's Task section, choose **Repeats** and how often (every N days, weeks, months or years). Ticking it done, or setting progress to 100%, moves it to its next date, not done and at 0%; it skips ahead to the first date that isn't in the past, and a start date keeps its distance. Repeating tasks show ↻ in the Calendar, "every week" in My tasks, and repeat in calendar subscriptions. A repeating task with no due date gets today's.
- **Calendar** (dashboard sidebar): a month of every task with a due date across the maps you can open. Drag a task to another day to move its due date (a start date keeps its distance), or focus it and press Alt with an arrow key (Alt+↑/↓ moves a week). Click a task to open it on its map.
- **Calendar subscription** (Settings → Calendar subscription): a private `.ics` link (`/api/calendar/<secret>.ics`) with every task that has a due date, as all-day events that link back to the topic. Add it to any calendar app; it refreshes about hourly. Anyone with the link can read your task titles, so **Make a new link** retires the old one and **Turn off** removes it. A calendar service on the internet (Google Calendar, Outlook.com) can only fetch it if this server is reachable from the internet.
- **Workload** (dashboard sidebar, or ⌘P → Workload): each person's open tasks for six weeks at a time, for one team or all your maps. A task counts in every week from its start to its due date; overdue and undated tasks have their own columns. Set how many tasks make a full week (saved in your browser): a full week turns amber, more turns red. With a team chosen, members without tasks are listed as free. Choose a number to see the tasks, open one, or hand it to someone else. People are matched by the name in the task's assignee field, whatever its capitals. At most 500 tasks are counted.
- **What stays with the owner**: renaming the map, moving it, starring, folders, trash, version history, share links and templates.
- **Comments and mentions**: on a shared map, comments show who wrote them, and typing `@` suggests the people the map is shared with. **Mentions** in the dashboard sidebar lists every comment that mentions you.
- The live connection is a WebSocket at `/api/maps/{id}/live` (proxied by nginx). Rooms live in the backend process's memory, which suits the single backend process this app runs.

## Administration

The account menu shows **Administration** to administrators: totals for the server (accounts, maps, maps in trash, teams, storage used by images and attachments) and every account with its map count, storage and last edit. Administrators see totals, never anyone's maps.

- **Disable** an account: it's signed out everywhere at once and can't sign in (it's told the account is disabled, but only after the right password). **Enable** lets it back in. Its maps stay as they are.
- **Make admin** / **Remove admin**. You can't change your own account there; ask another administrator, or use `make admin`.
- The first account created on a new server is its administrator. On a server that existed before 0.0.21, run `make admin EMAIL=you@example.com`.

## AI assist

Optional. Put an Anthropic API key in `.env` as `AI_API_KEY` and restart (`make up`); without one, no AI menus appear. The ✨ menu in the editor toolbar can:

- **Generate a map from a prompt**, under the central topic;
- **Expand the selected topic** with 3, 5 or 8 new ideas;
- **Summarise a branch** into the topic's note;
- **Convert pasted text** into topics.

Results stream into the map as they arrive (Stop ends a request early), and one undo removes everything a request added. What you send (the prompt, topic titles or text) goes to Anthropic's API. The backend talks to the model only through `backend/app/ai/` (`AIProvider` in `base.py`), so another model or provider can be plugged in there.

## Structures

Choose a structure in the inspector's **Structure** tab: mind map (balanced, clockwise, anticlockwise), logic chart, org chart, tree chart, brace map (right/left or down/up), timeline (horizontal/vertical), fishbone (head right/left), matrix and tree table. Select a topic and tick **Use its own structure** to lay out just that branch differently. The layout engine (`frontend/src/layout`) has one file per structure; each lays out a subtree as a block that its parent places as one unit.

## Views and modes

- **Map / Outline / Gantt / Brainstorm / Board / Table** (switcher in the top bar). All views edit the same sheet and share undo.
- **Outline**: an editable indented list. Enter adds a topic, Tab / Shift+Tab indent and outdent, Alt+Shift+↑/↓ reorders, Alt+←/→ collapses, Backspace on an empty row deletes it, and pasting several lines adds them as subtopics.
- **Gantt**: topics with a task start or due date. Drag a bar to move it, drag its ends to change the dates (or use ←/→, Shift+←/→, Alt+←/→ on a focused bar). "Schedule a topic" gives any topic a 3-day task starting today.
- **Linked tasks**: in the inspector's Task section, choose what a task is **Waiting for**. The Gantt draws an arrow between them (red when the waiting task starts too early). Moving a task there moves the ones waiting for it later when they would start before it ends; turn that off with **Move waiting tasks too**. The Board and My tasks show what a task is still waiting for. Links work within one sheet.
- **Table**: every topic as a row. Click a heading to sort (again for descending, a third time for map order), filter by text or to tasks only, and edit cells in place. **Fields…** adds custom fields.
- **Custom fields** (Table → Fields…, or the inspector's Fields section): text, number, date, choice or checkbox, up to 30 per sheet. Values show as tags on the map if you want them to, and numbers can add up along each branch, so a budget map totals itself. CSV and Word exports include them.
- **Study** (graduation cap in the toolbar, or `Mod+Alt+S`): flashcards from the selected branch. A topic with subtopics or notes is a card. Space shows the answer, 1 means missed, 2 means known. Missed cards come back in the same session; known ones after 1, 2, 4, 8, 16, then 32 days. Progress is kept in your browser, not in the map.
- **Board**: every topic with task details as a card in **To do** (0%), **Doing** (1–99%) or **Done**. Drag a card to another column, or use its arrow buttons; moving to Doing sets 50% unless it already had progress. Type in "Add a task…" to add a task under the central topic. Click a card to find it on the map. Overdue due dates are shown in red.
- **Brainstorm**: type ideas and press Enter, drag them into groups (or Alt+←/→ on a focused card), double-click a card to edit it, then add a group, or all groups, to the map as branches.
- **Present**: slides are made from the map (overview, each main branch, then subtopics that have subtopics). The camera glides between them and dims the rest. Press L for the slide list to reorder, hide or reset slides; the list is saved with the map.
- **Focus session** (timer icon in the toolbar, or the command palette): 5, 10, 15 or 25 minutes in zen mode with a countdown; add 5 minutes or stop at any time.
- **Record a presentation**: in presentation mode, the record button captures the screen (the browser asks which tab or window), optionally with your microphone, and saves a `.webm` video when you stop.
- **Zen mode** hides everything but the map (and goes full screen when the browser allows). **Minimap**: toggle it in the zoom bar; click or drag it to move around. **Filter** (funnel icon) dims topics without the chosen markers or labels. **Drill-down** shows one branch as if it were the whole map, with a breadcrumb back.

## Styling

- **App colours**: the Theme menu (monitor/sun/moon icon, top right) offers **System** (the default, follows your operating system's light or dark setting as it changes), **Light** or **Dark**.
- **Themes** (inspector → Theme): 300 original theme families, each with a light and a dark version, in eleven collections: **Classic** (100, such as Aurora, Tide, Blueprint and Sketch), **Pastel** (soft colours), **Bold** (main topics filled with solid colour), **Outline** (outlined central and main topics), **Minimal** (muted colours, thin lines, few frames), **Duotone** (one colour for the centre, another for main topics), **Nature** (earthy colours, organic shapes), **Retro** (vintage colours on cream paper with ruled lines and old type), **Vivid** (saturated colours, thick outlines, rainbow branches), **Contrast** (pure white or black canvas, deep colours and thick borders, for projectors, printing and low vision) and **Geometric** (diamond centre, square topics, straight lines on a grid). The list scrolls in its own box; filter it by collection or search it by name. The canvas follows the app's light/dark mode unless the map pins one. Per map you can also turn rainbow branches on or off, change the background colour and pattern (dots, grid, ruled lines, crosses, none), and set compact layout or the sibling/level gaps.
- **Stickers** (inspector → Topic → Image): 24 original illustrations (rocket, idea, goal, trophy and more) to put on a topic instead of uploading an image.
- **Topic style** (inspector → Style): shape (rectangle, rounded, capsule, ellipse, diamond, underline, none), fill/text/border colours, border width and dash, font, size, bold/italic, alignment, padding, wrap width, and the branch line to its subtopics (curved, straight, elbow, tapered; colour and width). The **format painter** copies one topic's style to the next topic you click (Shift-click to keep painting).
- **Relationships, boundaries, summaries, callouts**: from the toolbar's Insert menu or the shortcuts above. Click a relationship or boundary to edit it in the inspector; drag a relationship's round handles to bend it.

## Uploads

Images and attachments are stored on the `uploads` Docker volume (`/data/uploads`) and served only to the map's owner via `/api/attachments/{id}`. Unused uploads (no sheet or saved version refers to them) are deleted after 7 days; until then undo and version restore can bring them back. Allowed types: PNG, JPEG, GIF, WebP, PDF, TXT, MD, CSV, JSON, ZIP, Office/OpenDocument files, MP4, and sound (MP3, M4A, AAC, OGG, WAV, WebM audio), up to `MAX_UPLOAD_MB` (default 20). The server checks each file's contents against its extension, never serves uploads as HTML or SVG, and only shows images inline.

**Search inside attachments**: the dashboard's search and ⌘P find words in attached PDF, Word (`.docx`), PowerPoint (`.pptx`), Excel (`.xlsx`), OpenDocument, text, Markdown, CSV and JSON files, and in every file's name. A file is read just after it's uploaded; files from before this feature are read in the background when the server starts. Up to 200,000 characters and 500 pages are read per file. Scanned pages (pictures of text) and password-protected files can only be found by name.

**Voice notes** (inspector → Attachments → Record a voice note) are ordinary attachments, up to five minutes each. Browsers allow the microphone only on `localhost` or https; elsewhere, such as a phone on your Wi-Fi over plain http, the button opens the device's own recorder or file picker instead. Voice notes don't play on share links.

## Sheet format

A sheet's content is one JSON document (see `frontend/src/types/sheet.ts`, mirrored by `backend/app/schemas/sheet.py`). Topics are stored flat with `parentId`/`children` ids. The server validates the tree on every save (unknown fields, dangling ids, cycles and orphans are rejected) and keeps a full-text index of topic text. Saves send the map's `revision`; a stale revision gets `409`, and the editor then offers **Reload** or **Keep mine**. Older content is upgraded by per-`schemaVersion` migrations on both sides.
