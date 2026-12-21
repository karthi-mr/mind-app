/** Turning files (picker, paste, drag-in) into topic images and attachments. */
import type { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/api/client";
import {
  attachmentsKey,
  IMAGE_TYPES,
  uploadAttachment,
  type AttachmentInfo,
} from "@/api/attachments";
import { toast } from "@/components/toastStore";
import { addAttachment, fitImageSize, setImage } from "@/store/contentOps";
import { useDocStore } from "@/store/documentStore";

let queryClient: QueryClient | null = null;
/** The editor registers its query client so uploads can refresh the attachment list. */
export function setUploadQueryClient(client: QueryClient | null): void {
  queryClient = client;
}

export const isImageFile = (f: File) => IMAGE_TYPES.includes(f.type);

const FALLBACK_SIZE = { width: 240, height: 160 };

/** The image's pixel size; falls back to a default if it can't be decoded in time. */
function naturalSize(url: string, timeoutMs = 5000): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(FALLBACK_SIZE), timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      resolve({ width: img.naturalWidth || 240, height: img.naturalHeight || 160 });
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(FALLBACK_SIZE);
    };
    img.src = url;
  });
}

async function upload(file: File): Promise<AttachmentInfo | null> {
  const mapId = useDocStore.getState().mapId;
  if (!mapId) return null;
  try {
    const info = await uploadAttachment(mapId, file);
    void queryClient?.invalidateQueries({ queryKey: attachmentsKey(mapId) });
    return info;
  } catch (e) {
    const message = e instanceof ApiError ? e.message : "Upload failed";
    toast(`${file.name}: ${message}`, "error");
    return null;
  }
}

export async function insertImage(topicId: string, file: File): Promise<boolean> {
  const local = URL.createObjectURL(file);
  try {
    const [info, natural] = await Promise.all([upload(file), naturalSize(local)]);
    if (!info) return false;
    const size = fitImageSize(natural.width, natural.height);
    useDocStore.getState().commit("Add image", (d) => {
      if (!d.topics[topicId]) return;
      const placement = d.topics[topicId]?.image?.placement ?? "top";
      setImage(d, topicId, { src: info.url, attachmentId: info.id, placement, ...size });
    });
    return true;
  } finally {
    URL.revokeObjectURL(local);
  }
}

export async function attachFile(topicId: string, file: File): Promise<boolean> {
  const info = await upload(file);
  if (!info) return false;
  useDocStore.getState().commit("Attach file", (d) => {
    if (d.topics[topicId]) addAttachment(d, topicId, info.id);
  });
  return true;
}

/** First image becomes the topic's image; everything else is attached. */
export async function addFilesToTopic(topicId: string, files: File[]): Promise<void> {
  const image = files.find(isImageFile);
  const rest = files.filter((f) => f !== image);
  const jobs: Promise<boolean>[] = [];
  if (image) jobs.push(insertImage(topicId, image));
  for (const f of rest) jobs.push(attachFile(topicId, f));
  const done = (await Promise.all(jobs)).filter(Boolean).length;
  if (done > 0) toast(done === 1 ? "File added" : `${done} files added`, "success");
}

/** The topic that files go to when not dropped on a specific one. */
export function defaultFileTarget(): string | null {
  const { selection, sheet } = useDocStore.getState();
  if (!sheet) return null;
  return selection.length === 1 ? (selection[0] as string) : sheet.rootTopicId;
}
