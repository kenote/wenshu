import type { FastifyBaseLogger } from 'fastify'
import { Pool } from 'pg'
import { hashPassword } from './password.js'

const BOOTSTRAP_LOCK_A = 4815
const BOOTSTRAP_LOCK_B = 162342
const MAX_EMAIL_LENGTH = 320
const MAX_PASSWORD_LENGTH = 1024

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS admins (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admins_email_unique UNIQUE (email),
  CONSTRAINT admins_email_not_blank CHECK (length(email) > 0),
  CONSTRAINT admins_password_hash_scrypt CHECK (password_hash LIKE 'scrypt$%')
);

CREATE TABLE IF NOT EXISTS sessions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id bigint NOT NULL REFERENCES admins (id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sessions_token_hash_unique UNIQUE (token_hash),
  CONSTRAINT sessions_token_hash_sha256 CHECK (token_hash ~ '^[0-9a-f]{64}$')
);

CREATE INDEX IF NOT EXISTS sessions_admin_id_idx ON sessions (admin_id);

CREATE TABLE IF NOT EXISTS columns (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  sort integer NOT NULL,
  CONSTRAINT columns_name_not_blank CHECK (length(btrim(name)) > 0)
);

CREATE TABLE IF NOT EXISTS articles (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title text NOT NULL,
  summary text NOT NULL,
  body text NOT NULL,
  column_id bigint NOT NULL REFERENCES columns (id),
  status text NOT NULL,
  published_at timestamptz,
  CONSTRAINT articles_title_not_blank CHECK (length(btrim(title)) > 0),
  CONSTRAINT articles_status_valid CHECK (status IN ('draft', 'published')),
  CONSTRAINT articles_published_at_matches_status CHECK (
    (status = 'published' AND published_at IS NOT NULL)
    OR (status = 'draft' AND published_at IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS articles_column_id_idx ON articles (column_id);
CREATE INDEX IF NOT EXISTS articles_status_idx ON articles (status);
`

export function openPool(connectionString: string): Pool {
  return new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 2000,
    query_timeout: 2000,
  })
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export async function migrate(pool: Pool): Promise<void> {
  await pool.query(SCHEMA_SQL)
}

function isUsableEmail(email: string): boolean {
  return email.length > 0 && email.length <= MAX_EMAIL_LENGTH && email.includes('@') && !email.includes(' ')
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505'
}

function isForeignKeyViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23503'
}

export async function ensureFirstAdmin(
  pool: Pool,
  email: string | undefined,
  password: string | undefined,
  log: FastifyBaseLogger,
): Promise<void> {
  const normalized = email ? normalizeEmail(email) : ''
  const client = await pool.connect()
  try {
    await client.query('SELECT pg_advisory_lock($1::int, $2::int)', [BOOTSTRAP_LOCK_A, BOOTSTRAP_LOCK_B])
    const existing = await client.query('SELECT 1 FROM admins LIMIT 1')
    if ((existing.rowCount ?? 0) > 0) {
      log.info('admin already exists; password was not changed')
      return
    }

    if (!isUsableEmail(normalized) || !password || password.length > MAX_PASSWORD_LENGTH) {
      log.error('ADMIN_EMAIL and ADMIN_PASSWORD are required when no admin exists')
      return
    }

    const passwordHash = await hashPassword(password)
    try {
      await client.query('INSERT INTO admins (email, password_hash) VALUES ($1, $2)', [normalized, passwordHash])
    } catch (error) {
      if (isUniqueViolation(error)) {
        log.info('admin already exists; password was not changed')
        return
      }
      throw error
    }
    log.info({ email: normalized }, 'created the first admin')
  } finally {
    await client.query('SELECT pg_advisory_unlock($1::int, $2::int)', [BOOTSTRAP_LOCK_A, BOOTSTRAP_LOCK_B]).catch(() => {})
    client.release()
  }
}

export async function findAdminByEmail(
  pool: Pool,
  email: string,
): Promise<{ id: string; passwordHash: string } | null> {
  const result = await pool.query<{ id: string; password_hash: string }>(
    'SELECT id::text AS id, password_hash FROM admins WHERE email = $1',
    [email],
  )
  const row = result.rows[0]
  if (!row) {
    return null
  }
  return { id: row.id, passwordHash: row.password_hash }
}

export async function createSession(pool: Pool, adminId: string, tokenHash: string, expiresAt: Date): Promise<void> {
  await pool.query('INSERT INTO sessions (admin_id, token_hash, expires_at) VALUES ($1, $2, $3)', [
    adminId,
    tokenHash,
    expiresAt,
  ])
}

export async function findActiveSessionEmail(pool: Pool, tokenHash: string): Promise<string | null> {
  const result = await pool.query<{ email: string }>(
    `SELECT a.email
     FROM sessions AS s
     JOIN admins AS a ON a.id = s.admin_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  )
  return result.rows[0]?.email ?? null
}

export async function deleteActiveSession(pool: Pool, tokenHash: string): Promise<boolean> {
  const result = await pool.query('DELETE FROM sessions WHERE token_hash = $1 AND expires_at > now()', [tokenHash])
  return result.rowCount === 1
}

export type ColumnRow = {
  id: string
  name: string
  sort: number
}

export type ArticleStatus = 'draft' | 'published'

export type ArticleRow = {
  id: string
  title: string
  summary: string
  body: string
  columnId: string
  status: ArticleStatus
  publishedAt: Date | null
}

type ArticleSqlRow = {
  id: string
  title: string
  summary: string
  body: string
  column_id: string
  status: string
  published_at: Date | string | null
}

const ARTICLE_SELECT = `
  id::text AS id,
  title,
  summary,
  body,
  column_id::text AS column_id,
  status,
  published_at
`

function asArticleStatus(status: string): ArticleStatus {
  if (status === 'draft' || status === 'published') {
    return status
  }
  throw new Error(`unexpected article status: ${status}`)
}

function asPublishedAt(value: Date | string | null): Date | null {
  if (value === null) {
    return null
  }
  return value instanceof Date ? value : new Date(value)
}

function mapArticle(row: ArticleSqlRow): ArticleRow {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    body: row.body,
    columnId: row.column_id,
    status: asArticleStatus(row.status),
    publishedAt: asPublishedAt(row.published_at),
  }
}

export async function listColumns(pool: Pool): Promise<ColumnRow[]> {
  const result = await pool.query<ColumnRow>(
    'SELECT id::text AS id, name, sort FROM columns ORDER BY sort ASC, id ASC',
  )
  return result.rows
}

export async function insertColumn(pool: Pool, name: string, sort: number): Promise<ColumnRow> {
  const result = await pool.query<ColumnRow>(
    'INSERT INTO columns (name, sort) VALUES ($1, $2) RETURNING id::text AS id, name, sort',
    [name, sort],
  )
  const row = result.rows[0]
  if (!row) {
    throw new Error('insert column returned no row')
  }
  return row
}

export async function updateColumn(pool: Pool, id: string, name: string, sort: number): Promise<ColumnRow | null> {
  const result = await pool.query<ColumnRow>(
    'UPDATE columns SET name = $2, sort = $3 WHERE id = $1::bigint RETURNING id::text AS id, name, sort',
    [id, name, sort],
  )
  return result.rows[0] ?? null
}

export async function deleteColumnIfEmpty(pool: Pool, id: string): Promise<'deleted' | 'not_found' | 'conflict'> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const locked = await client.query('SELECT 1 FROM columns WHERE id = $1::bigint FOR UPDATE', [id])
    if ((locked.rowCount ?? 0) === 0) {
      await client.query('COMMIT')
      return 'not_found'
    }
    const articles = await client.query('SELECT 1 FROM articles WHERE column_id = $1::bigint LIMIT 1', [id])
    if ((articles.rowCount ?? 0) > 0) {
      await client.query('COMMIT')
      return 'conflict'
    }
    await client.query('DELETE FROM columns WHERE id = $1::bigint', [id])
    await client.query('COMMIT')
    return 'deleted'
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    if (isForeignKeyViolation(error)) {
      return 'conflict'
    }
    throw error
  } finally {
    client.release()
  }
}

export async function listArticles(pool: Pool, status: ArticleStatus | null): Promise<ArticleRow[]> {
  const result = await pool.query<ArticleSqlRow>(
    `SELECT ${ARTICLE_SELECT}
     FROM articles
     WHERE ($1::text IS NULL OR status = $1)
     ORDER BY id DESC`,
    [status],
  )
  return result.rows.map(mapArticle)
}

export async function insertArticle(
  pool: Pool,
  title: string,
  summary: string,
  body: string,
  columnId: string,
): Promise<ArticleRow | 'missing_column'> {
  try {
    const result = await pool.query<ArticleSqlRow>(
      `INSERT INTO articles (title, summary, body, column_id, status, published_at)
       VALUES ($1, $2, $3, $4::bigint, 'draft', NULL)
       RETURNING ${ARTICLE_SELECT}`,
      [title, summary, body, columnId],
    )
    const row = result.rows[0]
    if (!row) {
      throw new Error('insert article returned no row')
    }
    return mapArticle(row)
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      return 'missing_column'
    }
    throw error
  }
}

export async function updateArticle(
  pool: Pool,
  id: string,
  title: string,
  summary: string,
  body: string,
  columnId: string,
): Promise<ArticleRow | 'not_found' | 'missing_column'> {
  try {
    const result = await pool.query<ArticleSqlRow>(
      `UPDATE articles
       SET title = $2, summary = $3, body = $4, column_id = $5::bigint
       WHERE id = $1::bigint
       RETURNING ${ARTICLE_SELECT}`,
      [id, title, summary, body, columnId],
    )
    const row = result.rows[0]
    return row ? mapArticle(row) : 'not_found'
  } catch (error) {
    if (isForeignKeyViolation(error)) {
      return 'missing_column'
    }
    throw error
  }
}

export async function deleteArticle(pool: Pool, id: string): Promise<boolean> {
  const result = await pool.query('DELETE FROM articles WHERE id = $1::bigint', [id])
  return result.rowCount === 1
}

export async function publishArticle(pool: Pool, id: string): Promise<ArticleRow | null> {
  const result = await pool.query<ArticleSqlRow>(
    `UPDATE articles
     SET status = 'published',
         published_at = COALESCE(published_at, now())
     WHERE id = $1::bigint
     RETURNING ${ARTICLE_SELECT}`,
    [id],
  )
  const row = result.rows[0]
  return row ? mapArticle(row) : null
}

export async function unpublishArticle(pool: Pool, id: string): Promise<ArticleRow | null> {
  const result = await pool.query<ArticleSqlRow>(
    `UPDATE articles
     SET status = 'draft',
         published_at = NULL
     WHERE id = $1::bigint
     RETURNING ${ARTICLE_SELECT}`,
    [id],
  )
  const row = result.rows[0]
  return row ? mapArticle(row) : null
}
