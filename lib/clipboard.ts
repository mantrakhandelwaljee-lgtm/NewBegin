/**
 * Clipboard on a LAN preview (http://192.168.x.x) is an insecure context: `navigator.clipboard`
 * is undefined there, which is exactly why the copy button looked dead. This falls back to the
 * old selection trick and always reports whether it worked.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }

  try {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.top = "-1000px";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    field.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(field);
    return ok;
  } catch {
    return false;
  }
}

/** Native share sheet where it exists, clipboard where it does not. */
export async function shareText(title: string, url: string): Promise<"shared" | "copied" | "failed"> {
  try {
    if (navigator.share) {
      await navigator.share({ title, url });
      return "shared";
    }
  } catch {
    /* the user dismissed the sheet, or the platform refused: fall back */
  }
  return (await copyText(url)) ? "copied" : "failed";
}
