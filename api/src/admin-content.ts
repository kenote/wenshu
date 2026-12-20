import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import {
  deleteArticle,
  deleteColumnIfEmpty,
  findActiveSessionEmail,
  insertArticle,
  insertColumn,
  listArticles,
  listColumns,
  publishArticle,
  unpublishArticle,
  updateArticle,
  updateColumn,
  type ArticleRow,
  type ArticleStatus,
  type ColumnRow,
} from './db.js'
import { hashToken } from './token.js'

const INT4_MIN = -2147483648
const INT4_MAX = 2147483647
const BIGINT_MAX = 9223372036854775807n

type ErrorName = 'unauthorized' | 'bad request' | 'not found' | 'conflict' | 'unavailable'

function fail(reply: FastifyReply, status: number, error: ErrorName): { error: ErrorName } {
  reply.code(status)
  return { error }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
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

function readEntityId(value: unknown): string | null {
  let text: string
  if (typeof value === 'string') {
    text = value
  } else if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    text = String(value)
  } else {
    return null
  }
  if (!/^[1-9]\d*$/.test(text)) {
    return null
  }
  let id: bigint
  try {
    id = BigInt(text)
  } catch {
    return null
  }
  if (id <= 0n || id > BIGINT_MAX) {
    return null
  }
  return id.toString()
}

function readRouteId(params: unknown): string | null {
  if (!isRecord(params)) {
    return null
  }
  return readEntityId(params.id)
}

function readSort(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < INT4_MIN || value > INT4_MAX) {
    return null
  }
  return value
}

function readColumnWrite(body: unknown): { name: string; sort: number } | null {
  if (!isRecord(body) || typeof body.name !== 'string') {
    return null
  }
  const name = body.name.trim()
  const sort = readSort(body.sort)
  if (!name || sort === null) {
    return null
  }
  return { name, sort }
}

function readArticleWrite(payload: unknown): { title: string; summary: string; body: string; columnId: string } | null {
  if (
    !isRecord(payload) ||
    typeof payload.title !== 'string' ||
    typeof payload.summary !== 'string' ||
    typeof payload.body !== 'string'
  ) {
    return null
  }
  const title = payload.title.trim()
  const columnId = readEntityId(payload.columnId)
  if (!title || !columnId) {
    return null
  }
  return { title, summary: payload.summary, body: payload.body, columnId }
}

function readStatusQuery(query: unknown): ArticleStatus | null | 'invalid' {
  if (!isRecord(query) || !Object.prototype.hasOwnProperty.call(query, 'status')) {
    return null
  }
  if (query.status === 'draft' || query.status === 'published') {
    return query.status
  }
  return 'invalid'
}

function columnJson(row: ColumnRow): { id: string; name: string; sort: number } {
  return { id: row.id, name: row.name, sort: row.sort }
}

function articleJson(row: ArticleRow): {
  id: string
  title: string
  summary: string
  body: string
  columnId: string
  status: ArticleStatus
  publishedAt: string | null
} {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    body: row.body,
    columnId: row.columnId,
    status: row.status,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
  }
}

async function requireAdmin(
  pool: Pool | null,
  request: FastifyRequest,
): Promise<{ status: 401 | 503; error: 'unauthorized' | 'unavailable' } | null> {
  if (!pool) {
    return { status: 503, error: 'unavailable' }
  }
  const token = readBearer(request.headers.authorization)
  if (!token) {
    return { status: 401, error: 'unauthorized' }
  }
  const email = await findActiveSessionEmail(pool, hashToken(token))
  if (!email) {
    return { status: 401, error: 'unauthorized' }
  }
  return null
}

export function registerAdminContent(app: FastifyInstance, pool: Pool | null): void {
  app.get('/admin/columns', async (request, reply) => {
    const denied = await requireAdmin(pool, request)
    if (denied) {
      return fail(reply, denied.status, denied.error)
    }
    if (!pool) {
      return fail(reply, 503, 'unavailable')
    }
    const rows = await listColumns(pool)
    return rows.map(columnJson)
  })

  app.post('/admin/columns', async (request, reply) => {
    const denied = await requireAdmin(pool, request)
    if (denied) {
      return fail(reply, denied.status, denied.error)
    }
    if (!pool) {
      return fail(reply, 503, 'unavailable')
    }
    const input = readColumnWrite(request.body)
    if (!input) {
      return fail(reply, 400, 'bad request')
    }
    reply.code(201)
    return columnJson(await insertColumn(pool, input.name, input.sort))
  })

  app.patch('/admin/columns/:id', async (request, reply) => {
    const denied = await requireAdmin(pool, request)
    if (denied) {
      return fail(reply, denied.status, denied.error)
    }
    if (!pool) {
      return fail(reply, 503, 'unavailable')
    }
    const id = readRouteId(request.params)
    const input = readColumnWrite(request.body)
    if (!id || !input) {
      return fail(reply, id ? 400 : 404, id ? 'bad request' : 'not found')
    }
    const row = await updateColumn(pool, id, input.name, input.sort)
    if (!row) {
      return fail(reply, 404, 'not found')
    }
    return columnJson(row)
  })

  app.delete('/admin/columns/:id', async (request, reply) => {
    const denied = await requireAdmin(pool, request)
    if (denied) {
      return fail(reply, denied.status, denied.error)
    }
    if (!pool) {
      return fail(reply, 503, 'unavailable')
    }
    const id = readRouteId(request.params)
    if (!id) {
      return fail(reply, 404, 'not found')
    }
    const result = await deleteColumnIfEmpty(pool, id)
    if (result === 'not_found') {
      return fail(reply, 404, 'not found')
    }
    if (result === 'conflict') {
      return fail(reply, 409, 'conflict')
    }
    reply.code(204)
    return reply.send()
  })

  app.get('/admin/articles', async (request, reply) => {
    const denied = await requireAdmin(pool, request)
    if (denied) {
      return fail(reply, denied.status, denied.error)
    }
    if (!pool) {
      return fail(reply, 503, 'unavailable')
    }
    const status = readStatusQuery(request.query)
    if (status === 'invalid') {
      return fail(reply, 400, 'bad request')
    }
    const rows = await listArticles(pool, status)
    return rows.map(articleJson)
  })

  app.post('/admin/articles', async (request, reply) => {
    const denied = await requireAdmin(pool, request)
    if (denied) {
      return fail(reply, denied.status, denied.error)
    }
    if (!pool) {
      return fail(reply, 503, 'unavailable')
    }
    const input = readArticleWrite(request.body)
    if (!input) {
      return fail(reply, 400, 'bad request')
    }
    const created = await insertArticle(pool, input.title, input.summary, input.body, input.columnId)
    if (created === 'missing_column') {
      return fail(reply, 400, 'bad request')
    }
    reply.code(201)
    return articleJson(created)
  })

  app.patch('/admin/articles/:id', async (request, reply) => {
    const denied = await requireAdmin(pool, request)
    if (denied) {
      return fail(reply, denied.status, denied.error)
    }
    if (!pool) {
      return fail(reply, 503, 'unavailable')
    }
    const id = readRouteId(request.params)
    const input = readArticleWrite(request.body)
    if (!id) {
      return fail(reply, 404, 'not found')
    }
    if (!input) {
      return fail(reply, 400, 'bad request')
    }
    const updated = await updateArticle(pool, id, input.title, input.summary, input.body, input.columnId)
    if (updated === 'not_found') {
      return fail(reply, 404, 'not found')
    }
    if (updated === 'missing_column') {
      return fail(reply, 400, 'bad request')
    }
    return articleJson(updated)
  })

  app.delete('/admin/articles/:id', async (request, reply) => {
    const denied = await requireAdmin(pool, request)
    if (denied) {
      return fail(reply, denied.status, denied.error)
    }
    if (!pool) {
      return fail(reply, 503, 'unavailable')
    }
    const id = readRouteId(request.params)
    if (!id) {
      return fail(reply, 404, 'not found')
    }
    const deleted = await deleteArticle(pool, id)
    if (!deleted) {
      return fail(reply, 404, 'not found')
    }
    reply.code(204)
    return reply.send()
  })

  app.post('/admin/articles/:id/publish', async (request, reply) => {
    const denied = await requireAdmin(pool, request)
    if (denied) {
      return fail(reply, denied.status, denied.error)
    }
    if (!pool) {
      return fail(reply, 503, 'unavailable')
    }
    const id = readRouteId(request.params)
    if (!id) {
      return fail(reply, 404, 'not found')
    }
    const row = await publishArticle(pool, id)
    if (!row) {
      return fail(reply, 404, 'not found')
    }
    return articleJson(row)
  })

  app.post('/admin/articles/:id/unpublish', async (request, reply) => {
    const denied = await requireAdmin(pool, request)
    if (denied) {
      return fail(reply, denied.status, denied.error)
    }
    if (!pool) {
      return fail(reply, 503, 'unavailable')
    }
    const id = readRouteId(request.params)
    if (!id) {
      return fail(reply, 404, 'not found')
    }
    const row = await unpublishArticle(pool, id)
    if (!row) {
      return fail(reply, 404, 'not found')
    }
    return articleJson(row)
  })
}
