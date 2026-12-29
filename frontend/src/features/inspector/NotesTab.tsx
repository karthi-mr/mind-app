import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import clsx from "clsx";
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  RemoveFormatting,
  Strikethrough,
} from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { normalizeUrl, setNotes } from "@/store/contentOps";
import type { Topic } from "@/types/sheet";
import { edit, useSelectionInfo } from "./inspectorState";
import { Empty } from "./shared";

export function NotesTab() {
  const { topic, ids } = useSelectionInfo();
  if (!topic) {
    return (
      <Empty>
        {ids.length > 1
          ? "Select a single topic to edit its notes."
          : "Select a topic to write notes."}
      </Empty>
    );
  }
  // A fresh editor per topic keeps undo history and cursor state separate.
  return <NotesEditor key={topic.id} topic={topic} />;
}

const EMPTY_DOC = "<p></p>";

function NotesEditor({ topic }: { topic: Topic }) {
  const lastHtml = useRef(topic.notes?.html ?? EMPTY_DOC);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: "https",
          isAllowedUri: (url) => normalizeUrl(url) !== null,
        },
      }),
      Placeholder.configure({ placeholder: "Write notes for this topic…" }),
    ],
    content: topic.notes?.html ?? "",
    editorProps: {
      attributes: { "aria-label": "Topic notes", class: "px-4 py-3 text-sm" },
    },
    onUpdate: ({ editor: e }) => {
      const html = e.getHTML();
      lastHtml.current = html;
      edit(
        "Edit notes",
        (d) => setNotes(d, topic.id, { html, text: e.getText() }),
        `notes:${topic.id}`,
      );
    },
  });

  // Undo/redo (or another tab's reload) can change notes underneath the editor.
  const external = topic.notes?.html ?? EMPTY_DOC;
  useEffect(() => {
    if (!editor || external === lastHtml.current) return;
    lastHtml.current = external;
    editor.commands.setContent(external === EMPTY_DOC ? "" : external, { emitUpdate: false });
  }, [editor, external]);

  if (!editor) return null;
  return (
    <div className="flex h-full flex-col">
      <Toolbar editor={editor} />
      <EditorContent editor={editor} className="mf-rich min-h-0 flex-1 overflow-y-auto" />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
    }),
  });
  const chain = () => editor.chain().focus();

  const setLink = () => {
    const current = (editor.getAttributes("link").href as string | undefined) ?? "";
    const input = window.prompt("Link address", current);
    if (input === null) return;
    if (!input.trim()) {
      chain().extendMarkRange("link").unsetLink().run();
      return;
    }
    const href = normalizeUrl(input);
    if (href) chain().extendMarkRange("link").setLink({ href }).run();
  };

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex flex-wrap gap-0.5 border-b border-slate-200 px-2 py-1.5 dark:border-slate-800"
    >
      <Tool label="Bold" active={state.bold} onClick={() => chain().toggleBold().run()}>
        <Bold className="h-4 w-4" />
      </Tool>
      <Tool label="Italic" active={state.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic className="h-4 w-4" />
      </Tool>
      <Tool
        label="Strikethrough"
        active={state.strike}
        onClick={() => chain().toggleStrike().run()}
      >
        <Strikethrough className="h-4 w-4" />
      </Tool>
      <Tool label="Code" active={state.code} onClick={() => chain().toggleCode().run()}>
        <Code className="h-4 w-4" />
      </Tool>
      <Tool
        label="Heading 1"
        active={state.h1}
        onClick={() => chain().toggleHeading({ level: 1 }).run()}
      >
        <Heading1 className="h-4 w-4" />
      </Tool>
      <Tool
        label="Heading 2"
        active={state.h2}
        onClick={() => chain().toggleHeading({ level: 2 }).run()}
      >
        <Heading2 className="h-4 w-4" />
      </Tool>
      <Tool
        label="Bulleted list"
        active={state.bullet}
        onClick={() => chain().toggleBulletList().run()}
      >
        <List className="h-4 w-4" />
      </Tool>
      <Tool
        label="Numbered list"
        active={state.ordered}
        onClick={() => chain().toggleOrderedList().run()}
      >
        <ListOrdered className="h-4 w-4" />
      </Tool>
      <Tool label="Quote" active={state.quote} onClick={() => chain().toggleBlockquote().run()}>
        <Quote className="h-4 w-4" />
      </Tool>
      <Tool label="Link" active={state.link} onClick={setLink}>
        <Link2 className="h-4 w-4" />
      </Tool>
      <Tool
        label="Clear formatting"
        active={false}
        onClick={() => chain().unsetAllMarks().clearNodes().run()}
      >
        <RemoveFormatting className="h-4 w-4" />
      </Tool>
    </div>
  );
}

function Tool({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={clsx(
        "rounded-sm p-1.5",
        active
          ? "bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-white"
          : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
      )}
    >
      {children}
    </button>
  );
}
