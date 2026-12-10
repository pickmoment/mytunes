export function isDropboxHost(hostname: string): boolean {
  return ["dropbox.com", "www.dropbox.com", "dl.dropboxusercontent.com"].includes(hostname.toLowerCase());
}

export function dropboxFile(url: URL): { kind: string; id: string } | undefined {
  if (!["http:", "https:"].includes(url.protocol) || !isDropboxHost(url.hostname)) return;
  const match = url.pathname.match(/^\/(s|scl\/fi)\/([\w-]+)\/[^/]+$/);
  return match ? { kind: match[1], id: match[2] } : undefined;
}

// Fetch the file without the preview-page redirect, which blocks CORS requests.
// Keep rlkey and other access parameters; the sharing token st is only tracking.
export function normalizeDropboxUrl(input: string): string {
  const url = new URL(input);
  if (!dropboxFile(url)) return url.href;
  url.protocol = "https:";
  url.hostname = "dl.dropboxusercontent.com";
  url.port = "";
  for (const key of ["dl", "raw", "st"]) url.searchParams.delete(key);
  url.hash = "";
  return url.href;
}
