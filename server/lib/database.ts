import { Pool, type QueryResult, type QueryResultRow } from 'pg'

const connectionString = process.env.SUPABASE_DATABASE_URL?.trim()

if (!connectionString && process.env.NODE_ENV === 'production') {
  throw new Error('SUPABASE_DATABASE_URL must be set in production')
}

const isProduction = process.env.NODE_ENV === 'production'
const allowSelfSigned = process.env.SUPABASE_DB_SSL_ALLOW_SELF_SIGNED === 'true'

export const pool = new Pool({
  connectionString,
  ssl: isProduction ? { rejectUnauthorized: !allowSelfSigned } : false,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  query_timeout: 15_000,
})

pool.on('error', (err) => {
  console.error('[pg pool] Unexpected idle client error:', err)
})

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: readonly unknown[]
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params as unknown[])
}

export async function closePool(): Promise<void> {
  await pool.end()
}
