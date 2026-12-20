import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import test, { after, before } from 'node:test'
import { promisify } from 'node:util'
import { createApp, openPool } from '../api/dist/app.js'

const execFileAsync = promisify(execFile)
const containerName = `wenshu-auth-test-${randomBytes(4).toString('hex')}`
const adminEmail = 'editor@example.com'
const adminPassword = 's3cret-password'

let pool
let app

async function docker(args) {
  const { stdout } = await execFileAsync('docker', args, { encoding: 'utf8' })
  return stdout
}

async function waitForPostgres() {
  const deadline = Date.now() + 60_000
  let lastError
  while (Date.now() < deadline) {
    try {
      await execFileAsync('docker', [
        'exec',
        containerName,
        'psql',
        '-U',
        'wenshu',
        '-d',
        'wenshu',
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        'SELECT 1',
      ])
      return
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
  throw lastError instanceof Error ? lastError : new Error('postgres did not become ready')
}

async function connectApp() {
  const mapping = (await docker(['port', containerName, '5432/tcp'])).trim().split('\n')[0]
  const port = mapping.slice(mapping.lastIndexOf(':') + 1)
  const databaseUrl = `postgres://wenshu:wenshu@127.0.0.1:${port}/wenshu`
  const deadline = Date.now() + 30_000
  let lastError
  while (Date.now() < deadline) {
    const nextPool = openPool(databaseUrl)
    try {
      app = await createApp(nextPool, {
        adminEmail,
        adminPassword,
        logger: false,
      })
      pool = nextPool
      return
    } catch (error) {
      lastError = error
      await nextPool.end().catch(() => {})
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
  throw lastError instanceof Error ? lastError : new Error('could not connect to postgres')
}

before(async () => {
  await docker([
    'run',
    '-d',
    '--rm',
    '--name',
    containerName,
    '-e',
    'POSTGRES_USER=wenshu',
    '-e',
    'POSTGRES_PASSWORD=wenshu',
    '-e',
    'POSTGRES_DB=wenshu',
    '-p',
    '127.0.0.1::5432',
    'postgres:16',
  ])
  await waitForPostgres()
  await connectApp()
})

after(async () => {
  await app?.close()
  await pool?.end()
  await execFileAsync('docker', ['rm', '-f', containerName]).catch(() => {})
})

test('admin login and sessions', async (t) => {
  let sessionToken = ''

  await t.test('account login succeeds and stores only hashes', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { account: adminEmail, password: adminPassword },
    })
    assert.equal(response.statusCode, 200)
    const body = response.json()
    assert.equal(typeof body.token, 'string')
    assert.ok(body.token.length > 0)

    const admins = await pool.query('SELECT email, password_hash FROM admins')
    assert.equal(admins.rowCount, 1)
    assert.equal(admins.rows[0].email, adminEmail)
    assert.notEqual(admins.rows[0].password_hash, adminPassword)
    assert.equal(admins.rows[0].password_hash.includes(adminPassword), false)
    assert.match(admins.rows[0].password_hash, /^scrypt\$\d+\$\d+\$\d+\$[0-9a-f]+\$[0-9a-f]+$/)

    const sessions = await pool.query('SELECT token_hash, expires_at FROM sessions')
    assert.equal(sessions.rowCount, 1)
    const tokenHash = createHash('sha256').update(body.token).digest('hex')
    assert.equal(sessions.rows[0].token_hash, tokenHash)
    assert.notEqual(sessions.rows[0].token_hash, body.token)
    assert.equal(sessions.rows[0].token_hash.includes(body.token), false)
    assert.ok(new Date(sessions.rows[0].expires_at).getTime() > Date.now())

    const plaintext = await pool.query(
      `SELECT
         (SELECT count(*) FROM admins WHERE password_hash = $1 OR email = $1) AS password_hits,
         (SELECT count(*) FROM sessions WHERE token_hash = $2) AS token_hits`,
      [adminPassword, body.token],
    )
    assert.equal(Number(plaintext.rows[0].password_hits), 0)
    assert.equal(Number(plaintext.rows[0].token_hits), 0)
    console.log(`EVIDENCE password_hash=${admins.rows[0].password_hash}`)
    console.log(`EVIDENCE token_hash=${sessions.rows[0].token_hash}`)
    console.log('EVIDENCE plaintext_password_rows=0 plaintext_token_rows=0')

    sessionToken = body.token
  })

  await t.test('wrong password is rejected with the same body as a missing account', async () => {
    const wrongPassword = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { account: adminEmail, password: 'not-the-password' },
    })
    const missingAccount = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { account: 'missing@example.com', password: adminPassword },
    })
    const notAnEmail = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { account: 'not-an-email', password: adminPassword },
    })
    assert.equal(wrongPassword.statusCode, 401)
    assert.equal(missingAccount.statusCode, 401)
    assert.equal(notAnEmail.statusCode, 401)
    assert.deepEqual(wrongPassword.json(), { error: 'unauthorized' })
    assert.deepEqual(wrongPassword.json(), missingAccount.json())
    assert.deepEqual(wrongPassword.json(), notAnEmail.json())

    const sessions = await pool.query('SELECT count(*)::int AS count FROM sessions')
    assert.equal(sessions.rows[0].count, 1)
  })

  await t.test('unauthenticated /auth/me is rejected', async () => {
    const missing = await app.inject({ method: 'GET', url: '/auth/me' })
    assert.equal(missing.statusCode, 401)
    assert.deepEqual(missing.json(), { error: 'unauthorized' })

    const invalid = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: 'Bearer not-a-session' },
    })
    assert.equal(invalid.statusCode, 401)
    assert.deepEqual(invalid.json(), { error: 'unauthorized' })
  })

  await t.test('logout invalidates the token', async () => {
    const me = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: `Bearer ${sessionToken}` },
    })
    assert.equal(me.statusCode, 200)
    assert.deepEqual(me.json(), { account: adminEmail })

    const logout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { authorization: `Bearer ${sessionToken}` },
    })
    assert.equal(logout.statusCode, 204)
    assert.equal(logout.body, '')

    const afterLogout = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: `Bearer ${sessionToken}` },
    })
    assert.equal(afterLogout.statusCode, 401)
    assert.deepEqual(afterLogout.json(), { error: 'unauthorized' })

    const sessions = await pool.query('SELECT count(*)::int AS count FROM sessions')
    assert.equal(sessions.rows[0].count, 0)

    const again = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { authorization: `Bearer ${sessionToken}` },
    })
    assert.equal(again.statusCode, 401)
  })

  await t.test('an expired token is rejected', async () => {
    const raw = randomBytes(32).toString('base64url')
    const tokenHash = createHash('sha256').update(raw).digest('hex')
    await pool.query(
      `INSERT INTO sessions (admin_id, token_hash, expires_at)
       SELECT id, $1, now() - interval '1 minute' FROM admins WHERE email = $2`,
      [tokenHash, adminEmail],
    )
    const response = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: `Bearer ${raw}` },
    })
    assert.equal(response.statusCode, 401)
    assert.deepEqual(response.json(), { error: 'unauthorized' })
  })

  await t.test('an existing admin is not overwritten or duplicated', async () => {
    const beforeHash = await pool.query('SELECT password_hash FROM admins')
    const second = await createApp(pool, {
      adminEmail: 'other@example.com',
      adminPassword: 'replacement-password',
      logger: false,
    })
    await second.close()

    const afterRows = await pool.query('SELECT email, password_hash FROM admins')
    assert.equal(afterRows.rowCount, 1)
    assert.equal(afterRows.rows[0].email, adminEmail)
    assert.equal(afterRows.rows[0].password_hash, beforeHash.rows[0].password_hash)

    const oldPassword = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { account: adminEmail, password: adminPassword },
    })
    assert.equal(oldPassword.statusCode, 200)
    const replacement = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { account: adminEmail, password: 'replacement-password' },
    })
    assert.equal(replacement.statusCode, 401)
  })

  await t.test('health still reports postgres connected', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' })
    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.json(), { postgres: 'connected' })
    assert.equal(response.headers['access-control-allow-origin'], undefined)
  })

  await t.test('browser preflight can call auth from another port', async () => {
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/auth/login',
      headers: {
        origin: 'http://localhost:3000',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type',
      },
    })
    assert.equal(response.statusCode, 204)
    assert.equal(response.headers['access-control-allow-origin'], '*')
    assert.match(response.headers['access-control-allow-headers'], /Authorization/i)
    assert.match(response.headers['access-control-allow-headers'], /Content-Type/i)
  })
})
