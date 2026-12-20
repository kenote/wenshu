import { randomBytes } from 'node:crypto'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import { Pool } from 'pg'
import {
  createSession,
  deleteActiveSession,
  ensureFirstAdmin,
  findActiveSessionEmail,
  findAdminByEmail,
  migrate,
  normalizeEmail,
  openPool,
} from './db.js'
import { registerAdminContent } from './admin-content.js'
import { hashPassword, verifyPassword } from './password.js'
import { hashToken, newToken } from './token.js'

const DEFAULT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000
const MAX_EMAIL_LENGTH = 320
const MAX_PASSWORD_LENGTH = 1024

export type CreateAppOptions = {
  adminEmail?: string
  adminPassword?: string
  logger?: boolean
  sessionTtlMs?: number
}

export { openPool }

let dummyPasswordHash: Promise<string> | null = null

function dummyHash(): Promise<string> {
  dummyPasswordHash ??= hashPassword(randomBytes(32).toString('hex'))
  return dummyPasswordHash
}

function unauthorizedBody(): { error: 'unauthorized' } {
  return { error: 'unauthorized' }
}

function readBearer(header: string | undefined): string | null {
  if (!header) {
    return null
  }
  const parts = header.split(' ')
  if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
    return null
  }
  return parts[1]
}

function readCredentials(body: unknown): { account: string; password: string } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return null
  }
  const record = body as { account?: unknown; password?: unknown }
  if (typeof record.account !== 'string' || typeof record.password !== 'string') {
    return null
  }
  const account = normalizeEmail(record.account)
  const password = record.password
  if (!account || account.length > MAX_EMAIL_LENGTH || !password || password.length > MAX_PASSWORD_LENGTH) {
    return null
  }
  return { account, password }
}

function browserApiKind(url: string): 'auth' | 'admin' | null {
  const path = url.split('?')[0] ?? ''
  if (path === '/auth/login' || path === '/auth/logout' || path === '/auth/me') {
    return 'auth'
  }
  if (path.startsWith('/admin/')) {
    return 'admin'
  }
  return null
}

export async function createApp(pool: Pool | null, options: CreateAppOptions = {}): Promise<FastifyInstance> {
  const sessionTtlMs = options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS
  const app = Fastify({ logger: options.logger ?? true })

  app.addHook('onRequest', async (request, reply) => {
    const kind = browserApiKind(request.url)
    if (!kind) {
      return
    }
    reply.header('Access-Control-Allow-Origin', '*')
    reply.header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    reply.header(
      'Access-Control-Allow-Methods',
      kind === 'admin' ? 'GET, POST, PATCH, DELETE, OPTIONS' : 'GET, POST, OPTIONS',
    )
    if (request.method === 'OPTIONS') {
      reply.code(204)
      reply.send()
      return reply
    }
  })

  app.get('/health', async (request, reply) => {
    if (!pool) {
      reply.code(503)
      return { postgres: 'disconnected' }
    }

    try {
      const result = await pool.query('SELECT 1 AS ok')
      if (result.rowCount !== 1) {
        reply.code(503)
        return { postgres: 'disconnected' }
      }
      return { postgres: 'connected' }
    } catch (error) {
      const err = error instanceof Error ? error : new Error('postgres health check failed')
      request.log.error({ err }, 'postgres health check failed')
      reply.code(503)
      return { postgres: 'disconnected' }
    }
  })

  if (pool) {
    await migrate(pool)
    await ensureFirstAdmin(pool, options.adminEmail, options.adminPassword, app.log)
  }

  app.post('/auth/login', async (request, reply) => {
    if (!pool) {
      reply.code(503)
      return { error: 'unavailable' }
    }

    const credentials = readCredentials(request.body)
    if (!credentials) {
      reply.code(400)
      return { error: 'bad request' }
    }

    const admin = await findAdminByEmail(pool, credentials.account)
    const passwordMatches = admin
      ? await verifyPassword(credentials.password, admin.passwordHash)
      : await verifyPassword(credentials.password, await dummyHash())
    if (!admin || !passwordMatches) {
      reply.code(401)
      return unauthorizedBody()
    }

    const token = newToken()
    const expiresAt = new Date(Date.now() + sessionTtlMs)
    await createSession(pool, admin.id, hashToken(token), expiresAt)
    return { token }
  })

  app.post('/auth/logout', async (request, reply) => {
    return endSession(pool, request, reply)
  })

  registerAdminContent(app, pool)

  app.get('/auth/me', async (request, reply) => {
    if (!pool) {
      reply.code(503)
      return { error: 'unavailable' }
    }

    const token = readBearer(request.headers.authorization)
    if (!token) {
      reply.code(401)
      return unauthorizedBody()
    }

    const account = await findActiveSessionEmail(pool, hashToken(token))
    if (!account) {
      reply.code(401)
      return unauthorizedBody()
    }
    return { account }
  })

  return app
}

async function endSession(pool: Pool | null, request: FastifyRequest, reply: FastifyReply) {
  if (!pool) {
    reply.code(503)
    return { error: 'unavailable' }
  }

  const token = readBearer(request.headers.authorization)
  if (!token) {
    reply.code(401)
    return unauthorizedBody()
  }

  const deleted = await deleteActiveSession(pool, hashToken(token))
  if (!deleted) {
    reply.code(401)
    return unauthorizedBody()
  }

  reply.code(204)
  return reply.send()
}
