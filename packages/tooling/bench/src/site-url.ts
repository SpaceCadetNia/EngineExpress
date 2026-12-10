/** Keep existing /scenes/... query links inside an HTTPS deployment's repository prefix. */
export function siteResource(url: string, documentURL: string): string {
  return new URL(url.replace(/^\/+/, ''), new URL('./', documentURL)).href;
}
