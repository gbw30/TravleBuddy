/**
 * Where to go after sign-in. The value comes from the address bar, so only its
 * path and query are kept: whatever host it names, the visitor stays here.
 */
export function returnPath(callbackUrl: unknown) {
  if (typeof callbackUrl !== "string") return "/home";
  let url: URL;
  try {
    url = new URL(callbackUrl, "http://site.invalid");
  } catch {
    return "/home";
  }
  if (!/^https?:$/.test(url.protocol)) return "/home";
  // "//host" would be read as another site.
  if (url.pathname.startsWith("//")) return "/home";
  return `${url.pathname}${url.search}`;
}
