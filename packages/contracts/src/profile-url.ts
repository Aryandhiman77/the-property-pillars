/** Accept pasted domains while keeping unsupported URL schemes unchanged for validation. */
export function normalizeProfileUrl(value: string): string {
  const link = value.trim();
  if (link.startsWith("//")) return "https:" + link;
  if (/^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,}(?::\d{1,5})?(?:[/?#]|$)/i.test(link)) return "https://" + link;
  return link;
}
