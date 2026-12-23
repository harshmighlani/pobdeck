import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { DeckEnv } from './env.js'

const DATA_DIR = path.resolve(process.cwd(), '.data')
const DB_PATH = path.join(DATA_DIR, 'pobdeck.sqlite')
const FILES_DIR = path.join(DATA_DIR, 'files')
const MIGRATIONS_DIR = path.resolve(process.cwd(), 'migrations')

function normalizeParam(value: unknown): SQLInputValue {
  if (value === undefined || value === null) return null
  if (typeof value === 'boolean') return value ? 1 : 0
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  }
  return value as SQLInputValue
}

function toPlainRow<T>(row: Record<string, unknown> | undefined): T | null {
  return row ? ({ ...row } as T) : null
}

class LocalPreparedStatement {
  readonly #db: DatabaseSync
  readonly #query: string
  readonly #values: SQLInputValue[]

  constructor(db: DatabaseSync, query: string, values: SQLInputValue[] = []) {
    this.#db = db
    this.#query = query
    this.#values = values
  }

  bind(...values: unknown[]): LocalPreparedStatement {
    return new LocalPreparedStatement(this.#db, this.#query, values.map(normalizeParam))
  }

  executeRaw(): {
    rows: Record<string, unknown>[]
    changes: number
    lastInsertRowid: number | bigint
  } {
    const stmt = this.#db.prepare(this.#query)
    // D1 allows calling all()/first() on SELECT/RETURNING and run() on DML.
    // Checking columns() or falling back based on leading keyword cleanly handles both.
    const trimmed = this.#query.trimStart().toUpperCase()
    const mayReturnRows =
      trimmed.startsWith('SELECT') ||
      trimmed.startsWith('PRAGMA') ||
      trimmed.startsWith('WITH') ||
      /\bRETURNING\b/i.test(this.#query)
    if (mayReturnRows) {
      const rows = stmt.all(...this.#values) as Record<string, unknown>[]
      return { rows, changes: 0, lastInsertRowid: 0 }
    }
    const info = stmt.run(...this.#values)
    return {
      rows: [],
      changes: Number(info.changes),
      lastInsertRowid: info.lastInsertRowid,
    }
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.#db.prepare(this.#query)
    const row = stmt.get(...this.#values) as Record<string, unknown> | undefined
    if (!row) return null
    if (colName !== undefined) return (row[colName] ?? null) as T | null
    return toPlainRow<T>(row)
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const { rows, changes, lastInsertRowid } = this.executeRaw()
    return {
      results: rows.map((row) => ({ ...row }) as T),
      success: true,
      meta: {
        duration: 0,
        size_after: 0,
        rows_read: rows.length,
        rows_written: changes,
        last_row_id: Number(lastInsertRowid),
        changed_db: changes > 0,
        changes,
      },
    }
  }

  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const stmt = this.#db.prepare(this.#query)
    const info = stmt.run(...this.#values)
    const changes = Number(info.changes)
    return {
      results: [],
      success: true,
      meta: {
        duration: 0,
        size_after: 0,
        rows_read: 0,
        rows_written: changes,
        last_row_id: Number(info.lastInsertRowid),
        changed_db: changes > 0,
        changes,
      },
    }
  }

  async raw<T = unknown[]>(): Promise<T[]> {
    const { rows } = this.executeRaw()
    return rows.map((row) => Object.values(row) as T)
  }
}

function createSqliteD1(sqlite: DatabaseSync): D1Database {
  const db = {
    prepare(query: string) {
      return new LocalPreparedStatement(sqlite, query) as unknown as D1PreparedStatement
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      const results: D1Result<T>[] = []
      sqlite.exec('BEGIN IMMEDIATE')
      try {
        for (const stmt of statements) {
          const local = stmt as unknown as LocalPreparedStatement
          const { rows, changes, lastInsertRowid } = local.executeRaw()
          results.push({
            results: rows.map((row) => ({ ...row }) as T),
            success: true,
            meta: {
              duration: 0,
              size_after: 0,
              rows_read: rows.length,
              rows_written: changes,
              last_row_id: Number(lastInsertRowid),
              changed_db: changes > 0,
              changes,
            },
          })
        }
        sqlite.exec('COMMIT')
        return results
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
    async exec(query: string): Promise<D1ExecResult> {
      sqlite.exec(query)
      return { count: 1, duration: 0 }
    },
    async dump(): Promise<ArrayBuffer> {
      return readFileSync(DB_PATH).buffer.slice(0)
    },
    withSession() {
      return db as unknown as D1DatabaseSession
    },
  }
  return db as unknown as D1Database
}

function runMigrations(sqlite: DatabaseSync): void {
  sqlite.exec('PRAGMA foreign_keys = ON;')
  sqlite.exec('PRAGMA journal_mode = WAL;')
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _d1_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `)
  if (!existsSync(MIGRATIONS_DIR)) return
  const applied = new Set(
    (sqlite.prepare('SELECT name FROM _d1_migrations').all() as { name: string }[]).map(
      (row) => row.name,
    ),
  )
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort()
  for (const file of files) {
    if (applied.has(file)) continue
    const sql = readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    sqlite.exec('BEGIN IMMEDIATE')
    try {
      sqlite.exec(sql)
      sqlite
        .prepare('INSERT INTO _d1_migrations (name, applied_at) VALUES (?1, ?2)')
        .run(file, new Date().toISOString())
      sqlite.exec('COMMIT')
    } catch (error) {
      sqlite.exec('ROLLBACK')
      throw new Error(`Migration ${file} failed: ${String(error)}`, { cause: error })
    }
  }
}

interface FileMeta {
  contentType?: string
  etag: string
  size: number
  uploaded: string
}

function safeFilePath(key: string): string {
  const safeKey = key.replace(/[^a-zA-Z0-9._/-]/g, '_')
  const resolved = path.resolve(FILES_DIR, safeKey)
  if (!resolved.startsWith(FILES_DIR + path.sep)) {
    throw new Error('Invalid file key.')
  }
  return resolved
}

function createDiskR2(): R2Bucket {
  mkdirSync(FILES_DIR, { recursive: true })
  const metaPath = (key: string) => `${safeFilePath(key)}.meta.json`

  const readMeta = (key: string): FileMeta | null => {
    const file = safeFilePath(key)
    const meta = metaPath(key)
    if (!existsSync(file) || !existsSync(meta)) return null
    return JSON.parse(readFileSync(meta, 'utf8')) as FileMeta
  }

  const bucket = {
    async put(key: string, value: unknown, options?: R2PutOptions) {
      const target = safeFilePath(key)
      mkdirSync(path.dirname(target), { recursive: true })
      let bytes: Uint8Array
      if (value instanceof Uint8Array) bytes = value
      else if (value instanceof ArrayBuffer) bytes = new Uint8Array(value)
      else if (typeof value === 'string') bytes = new TextEncoder().encode(value)
      else if (value instanceof Blob) bytes = new Uint8Array(await value.arrayBuffer())
      else if (value instanceof ReadableStream) {
        bytes = new Uint8Array(await new Response(value).arrayBuffer())
      } else {
        bytes = new Uint8Array()
      }
      writeFileSync(target, bytes)
      const etag = createHash('sha256').update(bytes).digest('hex').slice(0, 32)
      const httpMetadata =
        options?.httpMetadata && !(options.httpMetadata instanceof Headers)
          ? options.httpMetadata
          : undefined
      const meta: FileMeta = {
        contentType: httpMetadata?.contentType ?? 'application/octet-stream',
        etag,
        size: bytes.byteLength,
        uploaded: new Date().toISOString(),
      }
      writeFileSync(metaPath(key), JSON.stringify(meta))
      return {
        key,
        size: meta.size,
        etag: meta.etag,
        httpEtag: `"${meta.etag}"`,
        uploaded: new Date(meta.uploaded),
        httpMetadata: { contentType: meta.contentType },
      }
    },
    async get(key: string, options?: R2GetOptions) {
      const meta = readMeta(key)
      if (!meta) return null
      const httpEtag = `"${meta.etag}"`
      const onlyIf = options?.onlyIf
      if (onlyIf instanceof Headers) {
        const ifNoneMatch = onlyIf.get('If-None-Match')
        if (ifNoneMatch && (ifNoneMatch === httpEtag || ifNoneMatch === meta.etag)) {
          return {
            key,
            size: meta.size,
            etag: meta.etag,
            httpEtag,
            uploaded: new Date(meta.uploaded),
            httpMetadata: { contentType: meta.contentType },
          }
        }
      }
      const data = readFileSync(safeFilePath(key))
      return {
        key,
        size: meta.size,
        etag: meta.etag,
        httpEtag,
        uploaded: new Date(meta.uploaded),
        httpMetadata: { contentType: meta.contentType },
        body: new Blob([data]).stream(),
        async arrayBuffer() {
          return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
        },
        async bytes() {
          return new Uint8Array(data)
        },
        async text() {
          return data.toString('utf8')
        },
        async json<T>() {
          return JSON.parse(data.toString('utf8')) as T
        },
        async blob() {
          return new Blob([data], { type: meta.contentType })
        },
      }
    },
    async head(key: string) {
      const meta = readMeta(key)
      if (!meta) return null
      return {
        key,
        size: meta.size,
        etag: meta.etag,
        httpEtag: `"${meta.etag}"`,
        uploaded: new Date(meta.uploaded),
        httpMetadata: { contentType: meta.contentType },
      }
    },
    async delete(keys: string | string[]) {
      for (const key of Array.isArray(keys) ? keys : [keys]) {
        const file = safeFilePath(key)
        const meta = metaPath(key)
        if (existsSync(file)) unlinkSync(file)
        if (existsSync(meta)) unlinkSync(meta)
      }
    },
  }
  return bucket as unknown as R2Bucket
}

function createAssetsFetcher(): Fetcher {
  const roots = [path.resolve(process.cwd(), 'dist'), path.resolve(process.cwd(), 'public')]
  const contentTypes: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
  }
  return {
    async fetch(input: RequestInfo | URL) {
      const url = new URL(input instanceof Request ? input.url : String(input))
      const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '')
      for (const root of roots) {
        const candidate = path.resolve(root, rel)
        if (!candidate.startsWith(root + path.sep)) continue
        const target = existsSync(candidate)
          ? candidate
          : existsSync(`${candidate}.html`)
            ? `${candidate}.html`
            : null
        if (!target) continue
        const ext = path.extname(target).toLowerCase()
        const body = readFileSync(target)
        return new Response(body, {
          status: 200,
          headers: { 'Content-Type': contentTypes[ext] ?? 'application/octet-stream' },
        })
      }
      return new Response('Not found', { status: 404 })
    },
  } as unknown as Fetcher
}

function createStubEmail(): SendEmail {
  return {
    async send(message) {
      console.info('[pobdeck] Email stub (not sent):', {
        to: message.to,
        subject: message.subject,
      })
    },
  } as unknown as SendEmail
}

export function createNodeEnv(): DeckEnv {
  mkdirSync(DATA_DIR, { recursive: true })
  const sqlite = new DatabaseSync(DB_PATH)
  runMigrations(sqlite)
  return {
    DB: createSqliteD1(sqlite),
    FILES: createDiskR2(),
    EMAIL: createStubEmail(),
    ASSETS: createAssetsFetcher(),
  }
}

export function createExecutionContext(): ExecutionContext {
  return {
    waitUntil(promise: Promise<unknown>) {
      promise.catch((error) => console.error('Background task failed', error))
    },
    passThroughOnException() {},
    props: {},
  } as unknown as ExecutionContext
}
