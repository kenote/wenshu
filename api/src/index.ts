import type { FastifyInstance } from 'fastify'
import { createApp } from './app.js'
import { openPool } from './db.js'

const connectionString = process.env.DATABASE_URL
const pool = connectionString ? openPool(connectionString) : null

let app: FastifyInstance
try {
  app = await createApp(pool, {
    adminEmail: process.env.ADMIN_EMAIL,
    adminPassword: process.env.ADMIN_PASSWORD,
  })
} catch (error) {
  await pool?.end()
  throw error
}

pool?.on('error', (err) => {
  app.log.error({ err }, 'postgres pool error')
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
