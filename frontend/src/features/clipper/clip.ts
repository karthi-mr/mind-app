/**
 * The web clipper: a bookmark that opens MindForge's /clip page with the title, address and
 * selected text of the page you're on. They travel after the # of the address, which browsers
 * never send to a server, so clipped text doesn't end up in any access log.
 */

export interface Clip {
  title: string;
  url: string;
  text: string;
}

/** Longest selection passed along; addresses can't be endless. */
export const MAX_SELECTION = 5000;

export function bookmarklet(origin: string): string {
  const target = JSON.stringify(`${origin}/clip#`);
  return (
    "javascript:(()=>{" +
    `const e=encodeURIComponent,s=String(getSelection()||"").slice(0,${MAX_SELECTION});` +
    `window.open(${target}+"t="+e(document.title)+"&u="+e(location.href)+"&s="+e(s),"_blank","noopener")` +
    "})()"
  );
}

export function parseClip(hash: string): Clip {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const url = params.get("u") ?? "";
  return {
    title: (params.get("t") ?? "").trim().slice(0, 500),
    // Only web pages: never a javascript: or file: address.
    url: /^https?:\/\//i.test(url) ? url : "",
    text: (params.get("s") ?? "").trim().slice(0, MAX_SELECTION),
  };
}
