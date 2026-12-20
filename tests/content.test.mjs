import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import test, { after, before } from 'node:test'
import { promisify } from 'node:util'
import { createApp, openPool } from '../api/dist/app.js'

const execFileAsync = promisify(execFile)
const containerName = `wenshu-content-test-${randomBytes(4).toString('hex')}`
const adminEmail = 'editor@example.com'
const adminPassword = 's3cret-password'
const markdown = '# 验收标题\n\n这是 **原文**，保留 Markdown。\n'
const editedMarkdown = '# 改后的标题\n\n仍然是 **Markdown** 原文。\n'

let pool
let app
let token = ''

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

function authHeaders() {
  return { authorization: `Bearer ${token}` }
}

async function counts() {
  const columns = await pool.query('SELECT count(*)::int AS count FROM columns')
  const articles = await pool.query('SELECT count(*)::int AS count FROM articles')
  return {
    columns: columns.rows[0].count,
    articles: articles.rows[0].count,
  }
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
  const login = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { account: adminEmail, password: adminPassword },
  })
  assert.equal(login.statusCode, 200)
  token = login.json().token
})

after(async () => {
  await app?.close()
  await pool?.end()
  await execFileAsync('docker', ['rm', '-f', containerName]).catch(() => {})
})

test('columns and articles', async (t) => {
  let columnId = ''
  let otherColumnId = ''
  let articleId = ''

  await t.test('unauthenticated writes are rejected and insert nothing', async () => {
    const beforeCounts = await counts()
    const column = await app.inject({
      method: 'POST',
      url: '/admin/columns',
      payload: { name: '未登录栏目' },
    })
    const article = await app.inject({
      method: 'POST',
      url: '/admin/articles',
      payload: {
        title: '未登录文章',
        body: markdown,
        columnId: '1',
      },
    })
    const columnList = await app.inject({ method: 'GET', url: '/admin/columns' })
    const articleList = await app.inject({ method: 'GET', url: '/admin/articles' })
    const invalid = await app.inject({
      method: 'POST',
      url: '/admin/columns',
      headers: { authorization: 'Bearer not-a-session' },
      payload: { name: '无效令牌' },
    })

    assert.equal(column.statusCode, 401)
    assert.deepEqual(column.json(), { error: 'unauthorized' })
    assert.equal(article.statusCode, 401)
    assert.deepEqual(article.json(), { error: 'unauthorized' })
    assert.equal(columnList.statusCode, 401)
    assert.equal(articleList.statusCode, 401)
    assert.equal(invalid.statusCode, 401)
    assert.equal(column.body.includes('未登录栏目'), false)
    assert.equal(article.body.includes('未登录文章'), false)

    const afterCounts = await counts()
    assert.deepEqual(afterCounts, beforeCounts)
    assert.equal(afterCounts.columns, 0)
    assert.equal(afterCounts.articles, 0)
    console.log(
      `EVIDENCE unauth_column=${column.statusCode} unauth_article=${article.statusCode} columns=${afterCounts.columns} articles=${afterCounts.articles}`,
    )
  })

  await t.test('column create does not require a sort field', async () => {
    const blank = await app.inject({
      method: 'POST',
      url: '/admin/columns',
      headers: authHeaders(),
      payload: { name: ' \n\t ' },
    })
    assert.equal(blank.statusCode, 400)
    assert.deepEqual(blank.json(), { error: 'bad request' })

    const created = await app.inject({
      method: 'POST',
      url: '/admin/columns',
      headers: authHeaders(),
      payload: { name: '默认排序栏目' },
    })
    assert.equal(created.statusCode, 201)
    assert.equal(created.json().name, '默认排序栏目')
    assert.equal(created.json().sort, 0)
    const stored = await pool.query('SELECT sort FROM columns WHERE id = $1::bigint', [created.json().id])
    assert.equal(stored.rows[0].sort, 0)

    const ignoredSort = await app.inject({
      method: 'POST',
      url: '/admin/columns',
      headers: authHeaders(),
      payload: { name: '忽略排序', sort: 9 },
    })
    assert.equal(ignoredSort.statusCode, 201)
    assert.equal(ignoredSort.json().sort, 0)

    const removedCreated = await app.inject({
      method: 'DELETE',
      url: `/admin/columns/${created.json().id}`,
      headers: authHeaders(),
    })
    const removedIgnored = await app.inject({
      method: 'DELETE',
      url: `/admin/columns/${ignoredSort.json().id}`,
      headers: authHeaders(),
    })
    assert.equal(removedCreated.statusCode, 204)
    assert.equal(removedIgnored.statusCode, 204)
    const afterCounts = await counts()
    assert.equal(afterCounts.columns, 0)
    assert.equal(afterCounts.articles, 0)
  })

  await t.test('article create does not accept a summary field', async () => {
    const column = await app.inject({
      method: 'POST',
      url: '/admin/columns',
      headers: authHeaders(),
      payload: { name: '摘要测试栏目' },
    })
    assert.equal(column.statusCode, 201)
    const columnIdForSummary = column.json().id

    const rejected = await app.inject({
      method: 'POST',
      url: '/admin/articles',
      headers: authHeaders(),
      payload: {
        title: '带摘要',
        summary: '不应保存',
        body: markdown,
        columnId: columnIdForSummary,
      },
    })
    assert.equal(rejected.statusCode, 400)
    assert.deepEqual(rejected.json(), { error: 'bad request' })
    assert.equal((await counts()).articles, 0)

    const created = await app.inject({
      method: 'POST',
      url: '/admin/articles',
      headers: authHeaders(),
      payload: {
        title: '无摘要文章',
        body: markdown,
        columnId: columnIdForSummary,
      },
    })
    assert.equal(created.statusCode, 201)
    assert.equal(created.json().summary, '')
    assert.equal(created.json().status, 'draft')
    assert.equal(created.json().publishedAt, null)
    const stored = await pool.query('SELECT summary, status FROM articles WHERE id = $1::bigint', [created.json().id])
    assert.equal(stored.rows[0].summary, '')
    assert.equal(stored.rows[0].status, 'draft')

    const removedArticle = await app.inject({
      method: 'DELETE',
      url: `/admin/articles/${created.json().id}`,
      headers: authHeaders(),
    })
    const removedColumn = await app.inject({
      method: 'DELETE',
      url: `/admin/columns/${columnIdForSummary}`,
      headers: authHeaders(),
    })
    assert.equal(removedArticle.statusCode, 204)
    assert.equal(removedColumn.statusCode, 204)
    const afterCounts = await counts()
    assert.equal(afterCounts.columns, 0)
    assert.equal(afterCounts.articles, 0)
  })

  await t.test('an admin can create columns and a draft article', async () => {
    const later = await app.inject({
      method: 'POST',
      url: '/admin/columns',
      headers: authHeaders(),
      payload: { name: '  新闻  ' },
    })
    const earlier = await app.inject({
      method: 'POST',
      url: '/admin/columns',
      headers: authHeaders(),
      payload: { name: '随笔' },
    })
    assert.equal(later.statusCode, 201)
    assert.equal(earlier.statusCode, 201)
    assert.equal(later.json().name, '新闻')
    assert.equal(later.json().sort, 0)
    assert.equal(earlier.json().sort, 0)
    columnId = later.json().id
    otherColumnId = earlier.json().id

    const renamed = await app.inject({
      method: 'PATCH',
      url: `/admin/columns/${columnId}`,
      headers: authHeaders(),
      payload: { name: '  新闻专栏  ' },
    })
    assert.equal(renamed.statusCode, 200)
    assert.equal(renamed.json().name, '新闻专栏')
    assert.equal(renamed.json().sort, 0)
    const renamedRow = await pool.query('SELECT name, sort FROM columns WHERE id = $1::bigint', [columnId])
    assert.equal(renamedRow.rows[0].name, '新闻专栏')
    assert.equal(renamedRow.rows[0].sort, 0)

    const missingColumn = await app.inject({
      method: 'POST',
      url: '/admin/articles',
      headers: authHeaders(),
      payload: { title: '无栏目', body: markdown, columnId: '999999' },
    })
    assert.equal(missingColumn.statusCode, 400)
    assert.deepEqual(missingColumn.json(), { error: 'bad request' })
    assert.equal((await counts()).articles, 0)

    const listed = await app.inject({
      method: 'GET',
      url: '/admin/columns',
      headers: authHeaders(),
    })
    assert.equal(listed.statusCode, 200)
    assert.deepEqual(
      listed.json().map((column) => column.name),
      ['新闻专栏', '随笔'],
    )

    const created = await app.inject({
      method: 'POST',
      url: '/admin/articles',
      headers: authHeaders(),
      payload: {
        title: '  验收文章标题  ',
        body: markdown,
        columnId,
        status: 'published',
        publishedAt: '2020-01-01T00:00:00.000Z',
      },
    })
    assert.equal(created.statusCode, 201)
    const article = created.json()
    assert.equal(article.title, '验收文章标题')
    assert.equal(article.summary, '')
    assert.equal(article.body, markdown)
    assert.equal(article.columnId, columnId)
    assert.equal(article.status, 'draft')
    assert.equal(article.publishedAt, null)
    assert.equal(article.body.includes('<h1'), false)
    assert.equal(article.body.includes('<strong'), false)
    articleId = article.id

    const stored = await pool.query(
      'SELECT title, summary, body, column_id::text AS column_id, status, published_at FROM articles WHERE id = $1::bigint',
      [articleId],
    )
    assert.equal(stored.rowCount, 1)
    assert.equal(stored.rows[0].title, '验收文章标题')
    assert.equal(stored.rows[0].summary, '')
    assert.equal(stored.rows[0].body, markdown)
    assert.equal(stored.rows[0].column_id, columnId)
    assert.equal(stored.rows[0].status, 'draft')
    assert.equal(stored.rows[0].published_at, null)
    console.log(`EVIDENCE markdown_body=${JSON.stringify(stored.rows[0].body)}`)
    console.log(`EVIDENCE created_status=${stored.rows[0].status} published_at=${String(stored.rows[0].published_at)}`)
  })

  await t.test('lists require a token and can filter by status', async () => {
    const missing = await app.inject({ method: 'GET', url: '/admin/articles' })
    assert.equal(missing.statusCode, 401)
    assert.equal(missing.body.includes('验收文章标题'), false)

    const drafts = await app.inject({
      method: 'GET',
      url: '/admin/articles?status=draft',
      headers: authHeaders(),
    })
    const published = await app.inject({
      method: 'GET',
      url: '/admin/articles?status=published',
      headers: authHeaders(),
    })
    const invalid = await app.inject({
      method: 'GET',
      url: '/admin/articles?status=other',
      headers: authHeaders(),
    })
    assert.equal(drafts.statusCode, 200)
    assert.equal(drafts.json().length, 1)
    assert.equal(drafts.json()[0].body, markdown)
    assert.equal(published.statusCode, 200)
    assert.deepEqual(published.json(), [])
    assert.equal(invalid.statusCode, 400)
    assert.deepEqual(invalid.json(), { error: 'bad request' })
  })

  await t.test('patch edits text and column without publishing', async () => {
    await pool.query(`UPDATE articles SET summary = '旧摘要' WHERE id = $1::bigint`, [articleId])
    const rejected = await app.inject({
      method: 'PATCH',
      url: `/admin/articles/${articleId}`,
      headers: authHeaders(),
      payload: {
        title: '不该改',
        summary: '新摘要',
        body: editedMarkdown,
        columnId: otherColumnId,
      },
    })
    assert.equal(rejected.statusCode, 400)
    const unchanged = await pool.query('SELECT title, summary FROM articles WHERE id = $1::bigint', [articleId])
    assert.equal(unchanged.rows[0].title, '验收文章标题')
    assert.equal(unchanged.rows[0].summary, '旧摘要')

    const patched = await app.inject({
      method: 'PATCH',
      url: `/admin/articles/${articleId}`,
      headers: authHeaders(),
      payload: {
        title: '改后的标题',
        body: editedMarkdown,
        columnId: otherColumnId,
        status: 'published',
        publishedAt: '2020-01-01T00:00:00.000Z',
      },
    })
    assert.equal(patched.statusCode, 200)
    assert.equal(patched.json().title, '改后的标题')
    assert.equal(patched.json().summary, '旧摘要')
    assert.equal(patched.json().body, editedMarkdown)
    assert.equal(patched.json().columnId, otherColumnId)
    assert.equal(patched.json().status, 'draft')
    assert.equal(patched.json().publishedAt, null)

    const stored = await pool.query('SELECT status, published_at, body FROM articles WHERE id = $1::bigint', [articleId])
    assert.equal(stored.rows[0].status, 'draft')
    assert.equal(stored.rows[0].published_at, null)
    assert.equal(stored.rows[0].body, editedMarkdown)
  })

  await t.test('publish writes a timestamp and unpublish clears it', async () => {
    const published = await app.inject({
      method: 'POST',
      url: `/admin/articles/${articleId}/publish`,
      headers: authHeaders(),
    })
    assert.equal(published.statusCode, 200)
    assert.equal(published.json().status, 'published')
    assert.equal(typeof published.json().publishedAt, 'string')
    const publishedAt = published.json().publishedAt

    const stored = await pool.query('SELECT status, published_at, body FROM articles WHERE id = $1::bigint', [articleId])
    assert.equal(stored.rows[0].status, 'published')
    assert.ok(stored.rows[0].published_at instanceof Date)
    assert.equal(stored.rows[0].body, editedMarkdown)
    console.log(`EVIDENCE published_status=${stored.rows[0].status} published_at=${stored.rows[0].published_at.toISOString()}`)

    const again = await app.inject({
      method: 'POST',
      url: `/admin/articles/${articleId}/publish`,
      headers: authHeaders(),
    })
    assert.equal(again.statusCode, 200)
    assert.equal(again.json().publishedAt, publishedAt)

    const unpublished = await app.inject({
      method: 'POST',
      url: `/admin/articles/${articleId}/unpublish`,
      headers: authHeaders(),
    })
    assert.equal(unpublished.statusCode, 200)
    assert.equal(unpublished.json().status, 'draft')
    assert.equal(unpublished.json().publishedAt, null)

    const cleared = await pool.query('SELECT status, published_at, body FROM articles WHERE id = $1::bigint', [articleId])
    assert.equal(cleared.rows[0].status, 'draft')
    assert.equal(cleared.rows[0].published_at, null)
    assert.equal(cleared.rows[0].body, editedMarkdown)
    console.log(`EVIDENCE unpublished_status=${cleared.rows[0].status} published_at=${String(cleared.rows[0].published_at)}`)
  })

  await t.test('a column that still has articles cannot be deleted', async () => {
    const columnBefore = await pool.query('SELECT id::text AS id, name FROM columns WHERE id = $1::bigint', [otherColumnId])
    const articleBefore = await pool.query('SELECT id::text AS id, title, body FROM articles WHERE id = $1::bigint', [articleId])
    const denied = await app.inject({
      method: 'DELETE',
      url: `/admin/columns/${otherColumnId}`,
      headers: authHeaders(),
    })
    assert.equal(denied.statusCode, 409)
    assert.deepEqual(denied.json(), { error: 'conflict' })

    const columnAfter = await pool.query('SELECT id::text AS id, name FROM columns WHERE id = $1::bigint', [otherColumnId])
    const articleAfter = await pool.query('SELECT id::text AS id, title, body FROM articles WHERE id = $1::bigint', [articleId])
    assert.deepEqual(columnAfter.rows, columnBefore.rows)
    assert.deepEqual(articleAfter.rows, articleBefore.rows)
    assert.equal(articleAfter.rows[0].body, editedMarkdown)
    console.log(
      `EVIDENCE delete_column=${denied.statusCode} column_remains=${columnAfter.rowCount} article_remains=${articleAfter.rowCount}`,
    )

    const removedArticle = await app.inject({
      method: 'DELETE',
      url: `/admin/articles/${articleId}`,
      headers: authHeaders(),
    })
    assert.equal(removedArticle.statusCode, 204)
    assert.equal(removedArticle.body, '')
    const removedColumn = await app.inject({
      method: 'DELETE',
      url: `/admin/columns/${otherColumnId}`,
      headers: authHeaders(),
    })
    assert.equal(removedColumn.statusCode, 204)
    const leftoverArticle = await pool.query('SELECT count(*)::int AS count FROM articles WHERE id = $1::bigint', [articleId])
    const leftoverColumn = await pool.query('SELECT count(*)::int AS count FROM columns WHERE id = $1::bigint', [otherColumnId])
    assert.equal(leftoverArticle.rows[0].count, 0)
    assert.equal(leftoverColumn.rows[0].count, 0)
    const newsRemains = await pool.query('SELECT count(*)::int AS count FROM columns WHERE id = $1::bigint', [columnId])
    assert.equal(newsRemains.rows[0].count, 1)
  })

  await t.test('there is no public article or column read API', async () => {
    const articles = await app.inject({ method: 'GET', url: '/articles' })
    const columns = await app.inject({ method: 'GET', url: '/columns' })
    const health = await app.inject({ method: 'GET', url: '/health' })
    assert.equal(articles.statusCode, 404)
    assert.equal(columns.statusCode, 404)
    assert.equal(articles.body.includes('验收文章标题'), false)
    assert.equal(articles.body.includes('改后的标题'), false)
    assert.equal(health.statusCode, 200)
    assert.deepEqual(health.json(), { postgres: 'connected' })
    assert.equal(health.headers['access-control-allow-origin'], undefined)
  })

  await t.test('admin responses can be called from another port', async () => {
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/admin/columns',
      headers: {
        origin: 'http://localhost:3000',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization, content-type',
      },
    })
    assert.equal(response.statusCode, 204)
    assert.equal(response.headers['access-control-allow-origin'], '*')
    assert.match(String(response.headers['access-control-allow-headers']), /Authorization/i)
    assert.match(String(response.headers['access-control-allow-methods']), /PATCH/)
    assert.match(String(response.headers['access-control-allow-methods']), /DELETE/)
  })
})
