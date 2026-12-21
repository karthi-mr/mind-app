/** AI assist: whether it's on, and streaming a reply as server-sent events. */
import { useQuery } from "@tanstack/react-query";
import { api, ApiError, refreshSession, toError } from "./client";

export interface AiStatus {
  enabled: boolean;
  provider: string | null;
  model: string | null;
}

export type AiAction = "generate" | "expand" | "summarise" | "convert";

/** AI menus are hidden unless the server says AI is on (and while that's unknown). */
export function useAiEnabled(): boolean {
  const status = useQuery({
    queryKey: ["ai-status"],
    queryFn: () => api<AiStatus>("/ai/status"),
    staleTime: Infinity,
    retry: false,
  });
  return status.data?.enabled === true;
}

/** Thrown when the reply stops part-way; the message is safe to show. */
export class AiStreamError extends Error {
  override name = "AiStreamError";
}

type ServerEvent =
  { type: "text"; text: string } | { type: "done" } | { type: "error"; message: string };

/**
 * POST the request and call `onText` with each piece of the reply as it arrives. Resolves
 * when the reply is complete; rejects with ApiError (request refused), AiStreamError (reply
 * stopped) or an AbortError (cancelled through `signal`).
 */
export async function streamAi(
  action: AiAction,
  body: unknown,
  onText: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const send = () =>
    fetch(`/api/ai/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(body),
      credentials: "include",
      signal,
    });
  let res = await send();
  if (res.status === 401 && (await refreshSession())) res = await send();
  if (!res.ok) throw await toError(res);
  if (!res.body) throw new AiStreamError("The AI reply was empty.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    let cut: number;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      for (const line of block.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const event = JSON.parse(line.slice(5).trim()) as ServerEvent;
        if (event.type === "text") onText(event.text);
        else if (event.type === "error") throw new AiStreamError(event.message);
        else if (event.type === "done") return;
      }
    }
    if (done) break;
  }
  throw new AiStreamError("The AI reply was cut off.");
}

export { ApiError };
