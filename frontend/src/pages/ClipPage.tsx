/** Where the web clipper bookmark lands: check the clip, pick a map, save. */
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, json } from "@/api/client";
import { mapsKey, useMaps } from "@/api/maps";
import { parseClip } from "@/features/clipper/clip";
import { FormError } from "./AuthLayout";

interface ClipResult {
  map_id: string;
  map_title: string;
}

export function ClipPage() {
  const { hash } = useLocation();
  const qc = useQueryClient();
  const maps = useMaps({ view: "active", sort: "updated_desc", q: "" });
  const [clip, setClip] = useState(() => parseClip(hash));
  const [mapId, setMapId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<ClipResult | null>(null);

  useEffect(() => {
    document.title = "Clip to MindForge";
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api<ClipResult>("/capture/clip", {
        method: "POST",
        body: json({ ...clip, ...(mapId ? { map_id: mapId } : {}) }),
      });
      setSaved(result);
      void qc.invalidateQueries({ queryKey: mapsKey });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the clip");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <div className="card p-6">
        <h1 className="text-xl font-bold">Clip to MindForge</h1>
        {saved ? (
          <div role="status" className="mt-4 space-y-4">
            <p className="text-sm">
              Saved to <strong>{saved.map_title}</strong>. You can close this tab.
            </p>
            <Link to={`/maps/${saved.map_id}`} className="btn-primary">
              Open the map
            </Link>
          </div>
        ) : (
          <form onSubmit={(e) => void save(e)} className="mt-4 space-y-4">
            <FormError message={error} />
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Title</span>
              <input
                className="input"
                maxLength={500}
                value={clip.title}
                onChange={(e) => setClip({ ...clip, title: e.target.value })}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Link</span>
              <input
                className="input"
                type="url"
                maxLength={2000}
                value={clip.url}
                onChange={(e) => setClip({ ...clip, url: e.target.value })}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Text, saved as the topic&apos;s note</span>
              <textarea
                className="input min-h-32"
                maxLength={5000}
                value={clip.text}
                onChange={(e) => setClip({ ...clip, text: e.target.value })}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Add to</span>
              <select className="input" value={mapId} onChange={(e) => setMapId(e.target.value)}>
                <option value="">Inbox (created if you don&apos;t have one)</option>
                {(maps.data ?? [])
                  .filter((m) => m.title !== "Inbox")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
              </select>
            </label>
            <button
              type="submit"
              className="btn-primary w-full"
              disabled={busy || !(clip.title.trim() || clip.url.trim() || clip.text.trim())}
            >
              {busy ? "Saving…" : "Save clip"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
