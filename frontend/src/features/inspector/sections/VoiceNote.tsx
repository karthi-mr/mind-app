import { Mic, Square } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "@/components/toastStore";
import { attachFile } from "@/features/editor/uploads";
import { SmallButton } from "../shared";
import { canRecordVoice, MAX_SECONDS, recordVoice, type VoiceRecording } from "./voice";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Record a short note onto a topic; it's saved as one of the topic's attachments. */
export function VoiceNote({ topicId }: { topicId: string }) {
  const [state, setState] = useState<"idle" | "asking" | "recording" | "saving">("idle");
  const [seconds, setSeconds] = useState(0);
  const recording = useRef<VoiceRecording | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const gone = useRef(false);

  // Selecting another topic, or leaving the map, stops the microphone.
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      recording.current?.cancel();
      recording.current = null;
    };
  }, []);

  const save = async (file: File) => {
    setState("saving");
    const ok = await attachFile(topicId, file);
    if (ok) toast("Voice note added", "success");
    if (!gone.current) setState("idle");
  };

  const stop = async () => {
    const current = recording.current;
    recording.current = null;
    if (current) await save(await current.stop());
  };
  const stopRef = useRef(stop);
  useLayoutEffect(() => {
    stopRef.current = stop;
  });

  useEffect(() => {
    if (state !== "recording") return;
    const started = Date.now();
    const timer = setInterval(() => {
      const passed = Math.floor((Date.now() - started) / 1000);
      setSeconds(passed);
      if (passed >= MAX_SECONDS) void stopRef.current();
    }, 250);
    return () => clearInterval(timer);
  }, [state]);

  const start = async () => {
    // Over plain http (a phone on the same Wi-Fi) pages can't use the microphone: offer the
    // phone's own recorder, or a sound file, instead.
    if (!canRecordVoice()) {
      picker.current?.click();
      return;
    }
    setState("asking");
    setSeconds(0);
    try {
      const made = await recordVoice();
      if (gone.current) {
        made.cancel();
        return;
      }
      recording.current = made;
      setState("recording");
    } catch {
      setState("idle");
      toast("The microphone isn't available. Allow it for this site and try again.", "error");
    }
  };

  return (
    <>
      <input
        ref={picker}
        type="file"
        accept="audio/*"
        capture
        className="hidden"
        aria-label="Choose a recording"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void save(file);
        }}
      />
      {state === "recording" ? (
        <SmallButton
          onClick={() => void stop()}
          className="bg-red-50 text-red-800 hover:bg-red-100 dark:bg-red-950 dark:text-red-200 dark:hover:bg-red-900"
        >
          <Square className="h-3.5 w-3.5 fill-current" /> Stop and save
          <span className="tabular-nums" aria-hidden>
            {clock(seconds)}
          </span>
        </SmallButton>
      ) : (
        <SmallButton onClick={() => void start()} disabled={state !== "idle"}>
          <Mic className="h-3.5 w-3.5" /> {state === "saving" ? "Saving…" : "Record a voice note"}
        </SmallButton>
      )}
    </>
  );
}
