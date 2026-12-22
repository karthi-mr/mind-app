/** Recording a voice note with the browser's MediaRecorder. */

export const MAX_SECONDS = 300;

const TYPES: [mime: string, ext: string][] = [
  ["audio/webm;codecs=opus", "weba"],
  ["audio/webm", "weba"],
  ["audio/mp4", "m4a"],
  ["audio/ogg;codecs=opus", "ogg"],
];

/** Browsers give the microphone only to pages on https or localhost. */
export function canRecordVoice(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.MediaRecorder !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia
  );
}

export interface VoiceRecording {
  /** Finish; resolves with the sound file. */
  stop: () => Promise<File>;
  /** Throw it away and let go of the microphone. */
  cancel: () => void;
}

export function voiceNoteName(at: Date, ext: string): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const day = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  return `Voice note ${day} ${pad(at.getHours())}.${pad(at.getMinutes())}.${ext}`;
}

export async function recordVoice(): Promise<VoiceRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const found = TYPES.find(([mime]) => MediaRecorder.isTypeSupported(mime));
  const recorder = new MediaRecorder(stream, found ? { mimeType: found[0] } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const release = () => stream.getTracks().forEach((t) => t.stop());
  recorder.start(1000);
  const started = new Date();
  return {
    stop: () =>
      new Promise<File>((resolve) => {
        const finish = () => {
          release();
          const type = (recorder.mimeType || "audio/webm").split(";")[0] as string;
          const ext = TYPES.find(([mime]) => mime.startsWith(type))?.[1] ?? "weba";
          resolve(new File(chunks, voiceNoteName(started, ext), { type }));
        };
        recorder.onstop = finish;
        if (recorder.state === "inactive") finish();
        else recorder.stop();
      }),
    cancel: () => {
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
      release();
    },
  };
}
