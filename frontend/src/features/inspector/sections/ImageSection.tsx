import { ImagePlus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { IMAGE_TYPES } from "@/api/attachments";
import { insertImage } from "@/features/editor/uploads";
import { resizeImage, setImage, setImagePlacement } from "@/store/contentOps";
import type { Topic, TopicImage } from "@/types/sheet";
import { edit, fieldClass, labelClass } from "../inspectorState";
import { NumberField, Section, SmallButton } from "../shared";

const PLACEMENTS: TopicImage["placement"][] = ["top", "bottom", "left", "right"];

export function ImageSection({ topic }: { topic: Topic }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const img = topic.image;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      await insertImage(topic.id, file);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <Section
      id="image"
      title="Image"
      action={
        img && (
          <SmallButton
            aria-label="Remove image"
            title="Remove image"
            onClick={() => edit("Remove image", (d) => setImage(d, topic.id, null))}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </SmallButton>
        )
      }
    >
      <input
        ref={input}
        type="file"
        accept={IMAGE_TYPES.join(",")}
        className="hidden"
        aria-label="Choose an image file"
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      {img ? (
        <div className="space-y-2">
          <img
            src={img.src}
            alt=""
            className="max-h-32 rounded border border-slate-200 object-contain dark:border-slate-700"
          />
          <div className="flex items-end gap-2">
            <div className="w-24">
              <label htmlFor="mf-img-width" className={labelClass}>
                Width
              </label>
              <NumberField
                id="mf-img-width"
                min={16}
                max={1600}
                value={Math.round(img.width)}
                onCommit={(w) => w && edit("Resize image", (d) => resizeImage(d, topic.id, w))}
              />
            </div>
            <div className="flex-1">
              <label htmlFor="mf-img-place" className={labelClass}>
                Position
              </label>
              <select
                id="mf-img-place"
                value={img.placement}
                onChange={(e) =>
                  edit("Move image", (d) =>
                    setImagePlacement(d, topic.id, e.target.value as TopicImage["placement"]),
                  )
                }
                className={fieldClass}
              >
                {PLACEMENTS.map((p) => (
                  <option key={p} value={p}>
                    {p === "top"
                      ? "Above text"
                      : p === "bottom"
                        ? "Below text"
                        : p === "left"
                          ? "Left of text"
                          : "Right of text"}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <SmallButton onClick={() => input.current?.click()} disabled={busy}>
            <ImagePlus className="h-3.5 w-3.5" /> {busy ? "Uploading…" : "Replace image"}
          </SmallButton>
        </div>
      ) : (
        <div>
          <button
            type="button"
            className="btn-ghost w-full border border-dashed border-slate-300 dark:border-slate-700"
            onClick={() => input.current?.click()}
            disabled={busy}
          >
            <ImagePlus className="h-4 w-4" /> {busy ? "Uploading…" : "Upload image"}
          </button>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            Or paste an image, or drop one onto a topic.
          </p>
        </div>
      )}
    </Section>
  );
}
