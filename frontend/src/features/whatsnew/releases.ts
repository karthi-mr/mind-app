/**
 * Every MindForge version, newest first. The first entry is the app's current version:
 * keep it equal to "version" in frontend/package.json and backend/pyproject.toml (a test
 * and `make lint` check both).
 *
 * Every change gets a new version: bump the last number, add an entry at the top.
 */
export interface Release {
  version: string;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  /** The build phase from the original plan, when the release was one. */
  phase?: string;
  items: string[];
}

export const RELEASES: Release[] = [
  {
    version: "0.0.26",
    date: "2026-12-29",
    title: "Package updates",
    items: [
      "Newer versions of the parts that move between pages (React Router 8), talk to the database (SQLAlchemy 2.1) and draw the app's lettering (Plus Jakarta Sans 6). Nothing works differently.",
    ],
  },
  {
    version: "0.0.25",
    date: "2026-12-29",
    title: "Search inside files, a workload view and safer, newer foundations",
    items: [
      "Search inside attachments: the search box and ⌘P now find words in attached PDF, Word, PowerPoint, Excel, OpenDocument and text files, and open the topic the file is on. Files you attached earlier are included.",
      "Workload (in the dashboard's sidebar): each person's open tasks by week, for a team or all your maps, showing who has too much and who is free. Hand a task to someone else right there.",
      "Security updates for the parts that make PDFs and move between pages.",
      "Newer versions of the main building blocks: React 19, Vite 8, Tailwind 4 and TypeScript 6.",
      "Every change on GitHub is now tested automatically, and packages are checked for security holes every week.",
    ],
  },
  {
    version: "0.0.24",
    date: "2026-12-22",
    title: "Linked tasks, custom fields, a table view, study mode and more",
    items: [
      "Linked tasks: in a topic's Task section choose what it is Waiting for. The Gantt draws arrows between linked tasks and moves the waiting ones along; the Board and My tasks show what's holding a task up.",
      "Custom fields: give topics your own fields, such as cost, status or owner. They show as tags on the map, and numbers add up along each branch.",
      "Table view (⌘⌥6): every topic as a row you can sort, filter and edit, with your fields as columns.",
      "Export to Word: headings, notes, pictures and tables of tasks and fields.",
      "Sharper PDFs: maps are drawn with real shapes and text, so they stay sharp at any zoom and can be searched.",
      "Study mode (⌘⌥S, or the graduation cap in the toolbar): a branch becomes flashcards. Cards you miss come back; cards you know return after longer and longer gaps.",
      "Voice notes: record up to five minutes onto a topic, from its Attachments section.",
      "Web clipper (Settings): a bookmark that saves any page's title, link and selected text into a map.",
      "Passkeys (Settings): sign in with your fingerprint, face or device PIN instead of a password.",
      "Fixed: equations were missing from PNG and PDF exports in Chrome.",
    ],
  },
  {
    version: "0.0.23",
    date: "2026-12-22",
    title: "Automatic backups, two-step sign-in and editing by touch",
    items: [
      "Automatic backups: every day the server saves the database and every uploaded file to its backups folder and keeps the latest 14. Administrators see the latest one, and any problem, on the Administration page.",
      "Two-step sign-in (Settings): ask for a code from an authenticator app as well as your password. You get ten recovery codes in case you lose your phone.",
      "Editing on phones and tablets: drag with one finger to move around, pinch to zoom, tap a topic to select it and double-tap to edit it. Drag a selected topic to move it.",
      "A toolbar along the bottom adds, edits, folds and deletes topics by touch, with undo, redo and the topic's details.",
      "On a phone the inspector opens from the bottom, and the dashboard's sidebar is behind a Menu button.",
    ],
  },
  {
    version: "0.0.22",
    date: "2026-12-22",
    title: "Recurring tasks, team templates, activity, topic links and statistics",
    items: [
      "Recurring tasks: in a topic's Task section choose Repeats, then every N days, weeks, months or years. Ticking it done moves it to its next date and starts it again; calendar subscriptions repeat it too.",
      "Team templates: Save as template can share a template with everyone in one of your teams. The gallery lists them under the team's name, and anyone who can open a map can now save it as a template.",
      "Activity (dashboard sidebar): recent changes across your maps, maps shared with you and your teams' maps, with who made them. Tick Only other people's changes to hide your own.",
      "Copy link to topic (⌘⌥K, the command palette, or the link button in the inspector's Link section). Opening the link zooms to that topic and makes it glow for a moment.",
      "Statistics (map menu): topics, words, depth, notes, tasks, comments, images and links for this sheet or the whole map, its labels, and a word cloud of its most-used words. Click a word to find it.",
    ],
  },
  {
    version: "0.0.21",
    date: "2026-12-22",
    title: "Calendar, teams, change history, slides and administration",
    items: [
      "Calendar (dashboard sidebar): a month of every task with a due date across your maps. Drag a task to another day to move it (its start date moves with it), or focus it and press Alt with an arrow key.",
      "Calendar subscription: Settings → Calendar subscription gives you a private link that shows your tasks in Apple Calendar, Outlook, Google Calendar or any calendar app. Make a new link or turn it off at any time.",
      "Teams: create a team, add people by email, and give it its own maps and folders. Everyone in the team can open and edit them, without sharing each map. Move one of your maps into a team from its ⋯ menu.",
      "Change history (map menu → Change history): who changed what and when, one entry per person per few minutes of editing. Undo one person's change without touching anyone else's later work.",
      "Export a map as PowerPoint slides (one slide per main branch, subtopics as bullets, notes as speaker notes) or as Mermaid mind map diagrams for GitHub, GitLab, Obsidian and Notion.",
      "Administration (account menu, for whoever runs the server): totals, every account with its maps and storage, and a way to disable an account or make someone an administrator.",
    ],
  },
  {
    version: "0.0.20",
    date: "2026-12-22",
    title: "Task board, reminders and embeds",
    items: [
      "Task board: a new Board view (⌘⌥5 / Ctrl+Alt+5) shows every task on the sheet as a card in To do, Doing or Done. Drag cards between columns (or use their arrows), add tasks straight into To do, and click a card to find it on the map.",
      "Task reminders: the bell tells you when a task on one of your maps, or a map shared with you, is due today or overdue. Each reminder comes once per due date; turn them off under Settings → Notifications.",
      "Your light/dark choice and accent colour are now saved to your account, so they follow you to every browser and device.",
      "Embed a map in another web page: in Share, the new </> button next to a link copies the embed code. Embedded maps show just the map, with a link to open it in MindForge.",
    ],
  },
  {
    version: "0.0.19",
    date: "2026-12-22",
    title: "Pick your accent colour",
    items: [
      "Choose the app's main colour from eight accents: Ember (the original orange), Amber, Ruby, Berry, Violet, Ocean, Forest and Graphite.",
      "Pick one in the Theme menu (the sun/moon button in the header) or under Settings → Appearance. The header, buttons, highlights, logo and page background all follow it, in light and dark mode.",
      "Your choice is saved in this browser and applied before the page appears, so there's no flash of the old colour. Map themes are unchanged.",
    ],
  },
  {
    version: "0.0.18",
    date: "2026-12-22",
    title: "A bolder, more colourful look",
    items: [
      "A new look across the app: a gradient header, a warm colourful background, rounder buttons, cards and fields, and a friendlier typeface (Plus Jakarta Sans, served from your own server).",
      "The dashboard sidebar has a colourful icon for each view, and the page you're on is highlighted in the brand gradient.",
      "Maps without a picture yet get a bright colour tile of their own; cards lift gently when you point at them.",
      "Sign-in and sign-up have a new split-screen design.",
      "In the editor: a gradient strip along the top, pill-shaped toolbars, and gradient highlights for the current view, sheet and inspector tab. Map themes are unchanged.",
      "Dark mode gets the same treatment, in deep navy.",
    ],
  },
  {
    version: "0.0.17",
    date: "2026-12-22",
    title: "My tasks, comment threads, notifications and installing the app",
    items: [
      "My tasks (dashboard sidebar or ⌘P): every task across your maps and maps shared with you, grouped into overdue, today, the next 7 days and later. Tick one done right there.",
      "Reply to a comment to start a thread, and resolve a thread once it's settled. Resolved threads fold away, and the comment count on a topic counts only open ones.",
      "A bell in the header tells you when someone mentions you or shares a map with you.",
      "Install MindForge as an app from the account menu (in Chrome and Edge), with its own icon and window.",
      "Maps you've opened recently still open without a connection; edits made offline are saved when you're back. Signing out removes the offline copies.",
      "Ideas sent with quick capture now appear straight away for anyone who has that map open.",
    ],
  },
  {
    version: "0.0.16",
    date: "2026-12-22",
    title: "Version numbers and this page",
    items: [
      "MindForge now has a version number, shown in the account menu and returned by the server's health check.",
      "This What's new page lists every version and what it brought. A dot on the account menu tells you when there's something you haven't seen yet.",
    ],
  },
  {
    version: "0.0.15",
    date: "2026-12-22",
    title: "Working together, command palette and account settings",
    items: [
      "Share a map with people by email, as editor or viewer. Maps shared with you appear under Shared with me.",
      "Edit together in real time: see who else is on the map, their cursors and selections, and each other's changes as you save.",
      "Comments show who wrote them, and typing @ mentions someone. The new Mentions page lists comments that mention you.",
      "Command palette (⌘P / Ctrl+P): run any command, open a map or jump to a topic. Quick capture drops ideas into an Inbox map without opening it.",
      "Type [[ in a topic to link to another map. The Structure tab shows which maps link here, plus topic counts and task progress.",
      "Labels across maps: click a label in the dashboard sidebar to see every topic that has it.",
      "Account settings: change your name, email and password, sign out everywhere, download all your maps, or delete your account.",
      "Import FreeMind and Freeplane (.mm) files.",
      "Focus sessions with a timer, recording a presentation as a video, and 24 stickers for topics.",
    ],
  },
  {
    version: "0.0.14",
    date: "2026-12-22",
    title: "300 map themes",
    items: [
      "100 more theme families in five new collections: Nature, Retro, Vivid, Contrast and Geometric.",
      "Two new background patterns: ruled lines and crosses.",
      "Contrast themes use pure white or black canvases and thick borders, for projectors, printing and low vision.",
    ],
  },
  {
    version: "0.0.13",
    date: "2026-12-22",
    title: "Hardening",
    phase: "Phase 10",
    items: [
      "Offline saving: changes made without a connection are kept in the browser and saved when you're back, even after closing the tab.",
      "Large maps stay fast, including the outline view.",
      "If one part of the editor breaks, only that part shows Try again; saving keeps working.",
      "Unused uploads are cleaned up after 7 days, and backups can be restored with one command.",
      "Browser tests with accessibility checks, and buttons that are easier to read.",
    ],
  },
  {
    version: "0.0.12",
    date: "2026-12-21",
    title: "200 map themes in collections",
    items: [
      "200 theme families in six collections: Classic, Pastel, Bold, Outline, Minimal and Duotone.",
      "The theme list scrolls in its own box, with collection filters and a search field.",
    ],
  },
  {
    version: "0.0.11",
    date: "2026-12-21",
    title: "Empty trash and more themes",
    items: [
      "Empty the trash in one click.",
      "Dropdown arrows sit properly inside their boxes.",
      "8 more theme families: Lagoon, Sakura, Dusk, Canyon, Mint, Blueprint, Sketch and Neon.",
    ],
  },
  {
    version: "0.0.10",
    date: "2026-12-21",
    title: "Share links and AI assist",
    phase: "Phase 9",
    items: [
      "Read-only share links that work without an account, with an optional expiry date and password.",
      "Optional AI assist: generate a map from a prompt, add ideas to a topic, summarise a branch, or turn pasted text into topics.",
    ],
  },
  {
    version: "0.0.9",
    date: "2026-12-21",
    title: "System, light or dark",
    items: ["The app follows your system's light or dark setting, or you can choose one yourself."],
  },
  {
    version: "0.0.8",
    date: "2026-12-21",
    title: "Import and export",
    phase: "Phase 8",
    items: [
      "Import .xmind, Markdown, OPML, indented text and MindForge files as new maps.",
      "Export a sheet as PNG, SVG, PDF or CSV, or print it; export a whole map as Markdown, OPML, text or MindForge JSON.",
      "Map cards on the dashboard show a picture of the map.",
    ],
  },
  {
    version: "0.0.7",
    date: "2026-12-21",
    title: "Sheets, folders and version history",
    phase: "Phase 7",
    items: [
      "Several sheets in one map, as tabs at the bottom of the editor.",
      "Folders, archive, and a trash that keeps maps for 30 days.",
      "Version history: automatic snapshots while you edit, named versions, and restore.",
      "Start from 14 templates or 9 empty skeletons, and save your own maps as templates.",
      "Search finds text inside maps and jumps straight to the topic.",
    ],
  },
  {
    version: "0.0.6",
    date: "2026-12-21",
    title: "Views and modes",
    phase: "Phase 6",
    items: [
      "Outline, Gantt and Brainstorm views of the same map.",
      "Presentation mode, with slides made from your map.",
      "Find & replace, filters by marker or label, drill-down into a branch, zen mode and a minimap.",
      "Clicking options no longer leaves a coloured outline.",
    ],
  },
  {
    version: "0.0.5",
    date: "2026-12-21",
    title: "Themes and styling",
    phase: "Phase 5",
    items: [
      "8 theme families, each in light and dark.",
      "Style any topic: shape, colours, border, font and branch lines, plus a format painter.",
      "Relationships, boundaries, summaries and callouts.",
    ],
  },
  {
    version: "0.0.4",
    date: "2026-12-21",
    title: "All structures",
    phase: "Phase 4",
    items: [
      "Logic chart, org chart, tree chart, brace map, timeline, fishbone, matrix and tree table, besides the mind map.",
      "Give one branch its own structure.",
      "Floating topics, and nudging a topic away from its automatic position.",
    ],
  },
  {
    version: "0.0.3",
    date: "2026-12-21",
    title: "Topic content",
    phase: "Phase 3",
    items: [
      "Notes, labels, markers, images, links, attachments, equations, task details and comments on any topic.",
      "An inspector panel to edit all of it.",
    ],
  },
  {
    version: "0.0.2",
    date: "2026-12-21",
    title: "The map editor",
    phase: "Phase 2",
    items: [
      "Build maps with the keyboard, drag topics around, select several at once, pan and zoom.",
      "Paste an outline to turn it into topics; undo and redo up to 200 steps.",
      "Changes save automatically, and you're asked what to do if the map changed in another tab.",
    ],
  },
  {
    version: "0.0.1",
    date: "2026-12-21",
    title: "First version",
    phase: "Phase 1",
    items: [
      "Sign up and sign in.",
      "A dashboard of your maps: grid or list, search and sort, starred, archived and trash.",
      "Dark mode, and everything runs with Docker.",
    ],
  },
];

export const APP_VERSION = (RELEASES[0] as Release).version;

/** Compare "a.b.c" versions: negative when a is older. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

const SEEN_KEY = "mf:lastSeenVersion";

/** True when this browser hasn't opened What's new since the current version came out. */
export function hasUnseenRelease(): boolean {
  try {
    const seen = localStorage.getItem(SEEN_KEY);
    return !seen || compareVersions(seen, APP_VERSION) < 0;
  } catch {
    return false;
  }
}

export const RELEASES_SEEN_EVENT = "mf:releases-seen";

export function markReleasesSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, APP_VERSION);
  } catch {
    // storage unavailable: the dot just stays
  }
  window.dispatchEvent(new Event(RELEASES_SEEN_EVENT));
}
