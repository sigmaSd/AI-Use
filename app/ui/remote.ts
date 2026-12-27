// Requests to the providers. A page can't send Cookie, User-Agent, Referer or Sec-Fetch-*, nor read another site's
// answer, so the app's own server makes the request (src/remote.ts) and hands back what it got.

interface Remote {
  status: number;
  statusText: string;
  url: string;
  setCookies: string[];
}

/** What the page reads of an answer: a Response, with the `url` it came from and the cookies it set. */
export type RemoteResponse = Pick<
  Response,
  "ok" | "status" | "statusText" | "url" | "headers" | "json" | "text"
> & {
  setCookies: string[];
};

export type GetRemote = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal },
) => Promise<RemoteResponse>;

/** GET `url`, made by the app's server. Throws when the site can't be reached. */
export const getRemote: GetRemote = async (url, { headers = {}, signal } = {}) => {
  const res = await fetch("/api/fetch", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url, headers }),
    ...(signal ? { signal } : {}),
  });
  const about = res.headers.get("x-remote");
  if (!about) {
    const { unreachable, error } = (await res.json().catch(() => ({}))) as {
      unreachable?: string;
      error?: string;
    };
    throw new Error(unreachable ?? error ?? `the app's server answered ${res.status}`);
  }
  const remote = JSON.parse(decodeURIComponent(about)) as Remote;
  return {
    ok: remote.status >= 200 && remote.status < 300,
    status: remote.status,
    statusText: remote.statusText,
    url: remote.url,
    setCookies: remote.setCookies,
    headers: res.headers,
    json: () => res.json(),
    text: () => res.text(),
  };
};
