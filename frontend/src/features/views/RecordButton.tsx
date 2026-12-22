/** Record the presentation to a video file (screen or tab, optionally with the microphone). */
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Circle, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/toastStore";
import { safeFileName, saveBlob } from "@/io/download";
import { canRecord, type Recording, startRecording } from "./recorder";
import { formatRemaining } from "./focusSession";

export function RecordButton({ className, title }: { className: string; title: string }) {
  const [recording, setRecording] = useState<Recording | null>(null);
  const [started, setStarted] = useState(0);
  const [now, setNow] = useState(0);
  const active = useRef<Recording | null>(null);

  const finish = async (rec: Recording) => {
    if (active.current !== rec) return;
    active.current = null;
    setRecording(null);
    const blob = await rec.stop();
    const ext = rec.mimeType.includes("mp4") ? "mp4" : "webm";
    saveBlob(blob, safeFileName(`${title} presentation`, ext));
    toast("Recording saved to your downloads", "success");
  };

  const start = async (withMic: boolean) => {
    try {
      const rec = await startRecording(withMic);
      active.current = rec;
      rec.onEnded(() => void finish(rec));
      setRecording(rec);
      setStarted(Date.now());
      setNow(Date.now());
    } catch (err) {
      // Cancelling the browser's "choose what to share" dialog lands here too.
      if (err instanceof DOMException && err.name === "NotAllowedError") return;
      toast(err instanceof Error ? err.message : "Couldn't start recording", "error");
    }
  };

  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [recording]);

  // Leaving presentation mode while recording still saves what was recorded.
  useEffect(
    () => () => {
      const rec = active.current;
      if (rec) void finish(rec);
    },
    // finish only reads refs and stable setters
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (!canRecord()) return null;
  if (recording) {
    return (
      <button
        className={`${className} gap-1.5 text-red-600`}
        onClick={() => void finish(recording)}
        aria-label="Stop recording and save"
        title="Stop recording and save the video"
      >
        <Square className="h-3.5 w-3.5 fill-current" />
        <span className="text-xs tabular-nums">{formatRemaining(now - started)}</span>
      </button>
    );
  }
  return (
    <Menu.Root>
      <Menu.Trigger className={className} aria-label="Record presentation" title="Record a video">
        <Circle className="h-4 w-4 text-red-600" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          side="top"
          sideOffset={8}
          className="card z-[60] min-w-56 p-1 text-sm shadow-lg"
        >
          <Menu.Item
            onSelect={() => void start(false)}
            className="cursor-pointer rounded-md px-3 py-2 outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800"
          >
            Record screen
          </Menu.Item>
          <Menu.Item
            onSelect={() => void start(true)}
            className="cursor-pointer rounded-md px-3 py-2 outline-none data-[highlighted]:bg-slate-100 dark:data-[highlighted]:bg-slate-800"
          >
            Record screen and microphone
          </Menu.Item>
          <p className="px-3 py-1.5 text-xs text-slate-500">
            Your browser asks what to share; pick this tab. The video is saved to your downloads.
          </p>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
