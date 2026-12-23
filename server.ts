import { existsSync } from 'node:fs'
import path from 'node:path'
import express, { type Request as ExpressRequest, type Response as ExpressResponse } from 'express'
import { createApp } from './src/worker/app.js'
import { createExecutionContext, createNodeEnv } from './src/worker/node-env.js'
import { runScheduled } from './src/worker/scheduled.js'

const PORT = Number(process.env.PORT) || 3000
const HOST = '0.0.0.0'
const IS_PROD = process.env.NODE_ENV === 'production'

const env = createNodeEnv()
const workerApp = createApp({
  authenticate: async () => ({
    status: 'ok',
    identity: { subject: 'pobdeck-local', name: 'Owner' },
  }),
  contentSecurityPolicy: null,
})

const WORKER_PATHS = ['/setup/status', '/api', '/mcp', '/frames', '/files', '/share', '/manifest.webmanifest']
const isWorkerRoute = (pathname: string) =>
  WORKER_PATHS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))

function requestUrl(req: ExpressRequest): string {
  const protoHeader = req.headers['x-forwarded-proto']
  const proto = (Array.isArray(protoHeader) ? protoHeader[0] : protoHeader)?.split(',')[0]?.trim() || req.protocol || 'http'
  const hostHeader = req.headers['x-forwarded-host'] ?? req.headers.host
  const host = (Array.isArray(hostHeader) ? hostHeader[0] : hostHeader)?.split(',')[0]?.trim() || `localhost:${PORT}`
  return `${proto}://${host}${req.originalUrl}`
}

async function readRawBody(req: ExpressRequest): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  return Buffer.concat(chunks)
}

async function handleWithWorker(req: ExpressRequest, res: ExpressResponse): Promise<void> {
  const url = requestUrl(req)
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item)
    } else {
      headers.set(key, value)
    }
  }
  const body = await readRawBody(req)
  const webRequest = new Request(url, {
    method: req.method,
    headers,
    body: body && body.byteLength > 0 ? new Uint8Array(body) : undefined,
  })
  const webResponse = await workerApp.fetch(webRequest, env, createExecutionContext())
  res.status(webResponse.status)
  webResponse.headers.forEach((value, key) => {
    res.append(key, value)
  })
  if (webResponse.body === null) {
    res.end()
    return
  }
  const bytes = Buffer.from(await webResponse.arrayBuffer())
  res.end(bytes)
}

async function start() {
  const app = express()
  app.set('trust proxy', true)

  app.use((req, res, next) => {
    if (!isWorkerRoute(req.path)) return next()
    handleWithWorker(req, res).catch(next)
  })

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist')
    app.use(express.static(distDir))
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next()
      if (req.path === '/setup' || req.path === '/setup/') {
        const setupHtml = path.join(distDir, 'setup.html')
        if (existsSync(setupHtml)) return res.sendFile(setupHtml)
      }
      if (!path.extname(req.path)) {
        return res.sendFile(path.join(distDir, 'index.html'))
      }
      return next()
    })
  } else {
    const { createServer } = await import('vite')
    const vite = await createServer({
      server: { middlewareMode: true, hmr: false, allowedHosts: true },
      appType: 'mpa',
    })
    app.use((req, res, next) => {
      if (req.path === '/setup' || req.path === '/setup/') {
        req.url = '/setup.html'
      }
      next()
    })
    app.use(vite.middlewares)
  }

  setInterval(() => {
    void runScheduled(env)
  }, 10 * 60_000).unref()

  app.listen(PORT, HOST, () => {
    console.log(`POBdeck listening on http://${HOST}:${PORT}`)
  })
}

start().catch((error) => {
  console.error('Failed to start POBdeck server', error)
  process.exit(1)
})
