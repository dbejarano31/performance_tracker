const callbackPath = '/auth/callback'
export function buildAuthCallbackUrl(origin: string): string {
  return new URL(callbackPath, origin).toString()
}
export function safeNextPath(next: string | null | undefined): string {
  if (!next?.startsWith('/') || /[\\\u0000-\u0020]/.test(next)) return '/'
  try {
    const base = 'https://app.example'
    const url = new URL(next, base)
    return url.origin === base && url.pathname !== callbackPath ? url.pathname + url.search + url.hash : '/'
  } catch { return '/' }
}
