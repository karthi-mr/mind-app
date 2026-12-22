/** Links straight to one topic: opening one selects the topic, zooms to it and highlights it. */

export function topicLink(mapId: string, sheetId: string, topicId: string): string {
  return `${window.location.origin}/maps/${mapId}?sheet=${encodeURIComponent(sheetId)}&topic=${encodeURIComponent(topicId)}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const FLASH_MS = 2400;

/** Pulse a topic on the canvas for a moment, so the eye finds it. */
export function flashTopic(topicId: string): void {
  const find = () =>
    document.querySelector<SVGGElement>(`[data-topic-id="${CSS.escape(topicId)}"]`);
  // The canvas may still be drawing right after a map opens: try for a moment.
  let tries = 0;
  const attempt = () => {
    const el = find();
    if (!el) {
      if (++tries < 20) setTimeout(attempt, 100);
      return;
    }
    el.classList.remove("mf-flash");
    // Restart the animation if it was already running.
    void el.getBoundingClientRect();
    el.classList.add("mf-flash");
    setTimeout(() => el.classList.remove("mf-flash"), FLASH_MS);
  };
  attempt();
}
