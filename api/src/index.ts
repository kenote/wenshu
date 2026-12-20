import Fastify from 'fastify'
import { Pool } from 'pg'

const connectionString = process.env.DATABASE_URL
const pool = connectionString
  ? new Pool({
      connectionString,
      max: 2,
      connectionTimeoutMillis: 2000,
      query_timeout: 2000,
    })
  : null

const app = Fastify({ logger: true })

pool?.on('error', (err) => {
  app.log.error({ err }, 'postgres pool error')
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

function readPort(value: string | undefined): number {
  const port = Number(value ?? '3001')
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535')
  }
  return port
}

const port = readPort(process.env.PORT)
const host = process.env.HOST ?? '0.0.0.0'

let closing = false
async function close() {
  if (closing) {
    return
  }
  closing = true
  await app.close()
  await pool?.end()
}

process.on('SIGINT', () => {
  void close().then(() => process.exit(0))
})
process.on('SIGTERM', () => {
  void close().then(() => process.exit(0))
})

await app.listen({ port, host })
