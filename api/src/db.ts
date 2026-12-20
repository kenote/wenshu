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
