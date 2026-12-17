import { Pool, type PoolClient } from 'pg'

let pool: Pool | undefined

function shouldRejectUnauthorizedTls(): boolean {
  const flag = process.env.DB_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase()
  if (flag === 'false' || flag === '0') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('DB_SSL_REJECT_UNAUTHORIZED=false is not permitted in production.')
    }
    return false
  }
  if (flag === 'true' || flag === '1') return true
  return process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'production'
}

function getPool(): Pool {
  if (pool) return pool

  const connectionString = process.env.DATABASE_URL ?? process.env.SUPABASE_DATABASE_URL
  if (!connectionString) {
    throw new Error('Missing DATABASE_URL or SUPABASE_DATABASE_URL.')
  }

  const useSsl =
    process.env.DB_SSL !== 'false' && !/[?&]sslmode=disable(?:&|$)/i.test(connectionString)

  pool = new Pool({
    connectionString,
    ...(useSsl ? { ssl: { rejectUnauthorized: shouldRejectUnauthorizedTls() } } : {}),
  })
  return pool
}

export async function withDatabaseTransaction<T>(
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect()
  try {
    await client.query('BEGIN')
    const result = await callback(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
