/**
 * Records the presentation: the browser shares a tab or screen (the user picks it), the
 * microphone is added when asked for, and the result is saved as a video file.
 */

export interface Recording {
  /** Stops recording; resolves with the video once the recorder has flushed. */
  stop: () => Promise<Blob>;
  /** Called when the user stops sharing from the browser's own controls. */
  onEnded: (fn: () => void) => void;
  mimeType: string;
}

const TYPES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4",
];

export function canRecord(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.MediaRecorder !== "undefined" &&
    !!navigator.mediaDevices?.getDisplayMedia
  );
}

export function recordingType(): string {
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

/** Mix two audio sources into one track; MediaRecorder records only one audio track. */
function mixAudio(streams: MediaStream[]): { tracks: MediaStreamTrack[]; close: () => void } {
  const withAudio = streams.filter((s) => s.getAudioTracks().length > 0);
  if (withAudio.length <= 1) {
    return { tracks: withAudio[0]?.getAudioTracks() ?? [], close: () => undefined };
  }
  const ctx = new AudioContext();
  const out = ctx.createMediaStreamDestination();
  for (const s of withAudio) ctx.createMediaStreamSource(s).connect(out);
  return { tracks: out.stream.getAudioTracks(), close: () => void ctx.close() };
}

export async function startRecording(withMic: boolean): Promise<Recording> {
  // preferCurrentTab and selfBrowserSurface are newer options some browsers accept.
  const options: DisplayMediaStreamOptions & {
    preferCurrentTab?: boolean;
    selfBrowserSurface?: "include" | "exclude";
  } = {
    video: { frameRate: 30 },
    audio: true,
    preferCurrentTab: true,
    selfBrowserSurface: "include",
  };
  const display = await navigator.mediaDevices.getDisplayMedia(options);
  let mic: MediaStream | null = null;
  if (withMic) {
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      mic = null; // no microphone or permission refused: record without it
    }
  }
  const audio = mixAudio(mic ? [display, mic] : [display]);
  const stream = new MediaStream([...display.getVideoTracks(), ...audio.tracks]);
  const mimeType = recordingType();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const release = () => {
    display.getTracks().forEach((t) => t.stop());
    mic?.getTracks().forEach((t) => t.stop());
    audio.close();
  };
  const ended: (() => void)[] = [];
  display.getVideoTracks()[0]?.addEventListener("ended", () => ended.forEach((fn) => fn()));
  recorder.start(1000);
  let stopped: Promise<Blob> | null = null;
  return {
    mimeType: recorder.mimeType || mimeType || "video/webm",
    onEnded: (fn) => ended.push(fn),
    stop: () => {
      stopped ??= new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          release();
          resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" }));
        };
        if (recorder.state === "inactive") recorder.onstop(new Event("stop"));
        else recorder.stop();
      });
      return stopped;
    },
  };
}
