// Private local cockpit and native sync. Exact routes only; no Studio, SQL or Auth admin routes.
import { createServer, request } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export function allowedCompanionRequest(method, target) {
  // Match the raw path to reject encoded and normalized path bypasses.
  const path = target.split('?')[0]
  return (method === 'GET' && ['/auth/v1/health', '/auth/v1/authorize', '/auth/v1/callback', '/auth/v1/user', '/rest/v1/workouts', '/rest/v1/provider_connections', '/rest/v1/apple_health_connections', '/rest/v1/apple_health_streams', '/rest/v1/apple_health_samples'].includes(path)) ||
    (method === 'POST' && ['/auth/v1/token', '/auth/v1/logout', '/rest/v1/rpc/activate_profile', '/functions/v1/apple-health/pair', '/functions/v1/apple-health/disconnect', '/functions/v1/apple-health/batch', '/rest/v1/rpc/is_invited'].includes(path))
}
export function createCompanionProxy() {
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const rawPath=req.url.split('?')[0]
    const shell=['/','/workouts','/health','/settings','/auth/callback'].includes(rawPath)
    const asset=/^\/(?:assets\/[A-Za-z0-9_.-]+|(?:icon-192|icon-512)\.png|manifest\.webmanifest|sw\.js|registerSW\.js|workbox-[a-zA-Z0-9]+\.js)$/.test(rawPath)
    if ((req.method==='GET'||req.method==='HEAD') && (shell||asset)) {
      try {
        const name=shell?'index.html':rawPath.slice(1)
        const data=await readFile(new URL('../.local/cockpit-build/'+name,import.meta.url))
        const extension=name.split('.').pop()
        const types={html:'text/html; charset=utf-8',js:'application/javascript',css:'text/css',png:'image/png',svg:'image/svg+xml',webmanifest:'application/manifest+json'}
        res.setHeader('Content-Type',types[extension]??'application/octet-stream')
        res.setHeader('Referrer-Policy','no-referrer')
        res.setHeader('X-Frame-Options','DENY')
        res.end(req.method==='HEAD'?undefined:data); return
      } catch { res.writeHead(503);res.end('Cockpit build unavailable. Run node scripts/build-private-cockpit.mjs.');return }
    }
    if (!allowedCompanionRequest(req.method, req.url)) { res.writeHead(404); res.end(); return }
    const chunks = []; let size = 0
    try {
      for await (const chunk of req) {
        size += chunk.length
        if (size > 262144) { res.writeHead(413); res.end(); return }
        chunks.push(chunk)
      }
      const headers = {}
      for (const name of ['authorization', 'apikey', 'content-type', 'accept', 'x-client-info', 'cookie', 'x-health-device-token', 'prefer', 'range', 'range-unit']) {
        if (req.headers[name]) headers[name] = req.headers[name]
      }
      const body = Buffer.concat(chunks)
      if (body.length) headers['content-length'] = String(body.length)
      const upstream = request({ hostname: '127.0.0.1', port: 54321, method: req.method, path: req.url, headers, timeout: 30000 }, response => {
        // Do not follow redirects: OAuth must navigate in the system browser.
        for (const name of ['content-type', 'location', 'set-cookie', 'retry-after', 'www-authenticate', 'content-range', 'range-unit']) {
          if (response.headers[name]) res.setHeader(name, response.headers[name])
        }
        res.writeHead(response.statusCode ?? 502)
        response.on('error', () => res.destroy())
        response.pipe(res)
      })
      upstream.on('timeout', () => upstream.destroy())
      upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() })
      res.on('close', () => upstream.destroy())
      upstream.end(body)
    } catch { if (!res.headersSent) res.writeHead(400); res.end() }
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createCompanionProxy()
  server.requestTimeout = 35000; server.headersTimeout = 10000
  server.listen(54329, '127.0.0.1', () => console.log('Private cockpit and companion proxy ready on loopback port 54329. Request logging disabled.'))
  server.on('error', () => { console.error('Cannot start companion proxy; check port 54329.'); process.exitCode = 1 })
}
