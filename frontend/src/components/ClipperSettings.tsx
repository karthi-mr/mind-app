/** Settings → Web clipper: a button to drag to the bookmarks bar. */
import { Copy, Scissors } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "@/components/toastStore";
import { bookmarklet } from "@/features/clipper/clip";
import { copyText } from "@/features/editor/topicLink";

export function ClipperSettings() {
  const link = useRef<HTMLAnchorElement>(null);
  const code = bookmarklet(window.location.origin);
  // React refuses javascript: addresses in JSX; this one is ours and only ever dragged.
  useEffect(() => link.current?.setAttribute("href", code), [code]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <a
          ref={link}
          href="#clipper"
          className="btn-primary cursor-grab"
          title="Drag me to your bookmarks bar"
          onClick={(e) => {
            e.preventDefault();
            toast("Drag this button to your bookmarks bar, then click it on any page");
          }}
        >
          <Scissors className="h-4 w-4" /> Clip to MindForge
        </a>
        <button
          type="button"
          className="btn-ghost"
          onClick={() =>
            void copyText(code).then((ok) =>
              toast(
                ok === false
                  ? "Couldn't copy the bookmark"
                  : "Copied. Paste it as a bookmark's address.",
                ok === false ? "error" : "success",
              ),
            )
          }
        >
          <Copy className="h-4 w-4" /> Copy instead
        </button>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
        <li>Drag the button to your browser&apos;s bookmarks bar.</li>
        <li>On any web page, select some text if you like, then click the bookmark.</li>
        <li>Pick a map and save. The page&apos;s title becomes a topic that links back to it.</li>
      </ol>
    </div>
  );
}
