/**
 * Auth0 Custom Database — VERIFY script (email verification)
 * Connection: Username-Password-Authentication (custom database)
 *
 * Marks a user's email as verified in public.user_credentials.
 * Signature is (email, callback). Return callback(null, true) on success.
 *
 * Sandbox globals used: configuration.
 */
function verify(email, callback) {
  const { Client } = require('pg')

  const connectionString = configuration.SUPABASE_DATABASE_URL
  if (!connectionString) {
    return callback(new Error('SUPABASE_DATABASE_URL is not configured for this connection.'))
  }

  const normalizedEmail = String(email || '')
    .trim()
    .toLowerCase()
  if (!normalizedEmail) {
    return callback(null, false)
  }

  let dsn
  try {
    dsn = new URL(connectionString)
  } catch (e) {
    return callback(new Error('SUPABASE_DATABASE_URL is malformed.'))
  }

  const rejectUnauthorized =
    String(configuration.DB_SSL_REJECT_UNAUTHORIZED || '').toLowerCase() === 'true'

  const client = new Client({
    user: decodeURIComponent(dsn.username),
    password: decodeURIComponent(dsn.password),
    host: dsn.hostname,
    port: dsn.port ? parseInt(dsn.port, 10) : 5432,
    database: dsn.pathname.replace(/^\//, '') || 'postgres',
    ssl: { rejectUnauthorized },
  })

  client.connect(function (connErr) {
    if (connErr) {
      return callback(connErr)
    }

    const sql =
      'UPDATE public.user_credentials ' +
      'SET email_verified = true, updated_at = now() ' +
      "WHERE lower(email) = $1 AND status <> $2 AND identity_provider = 'auth0'"

    client.query(sql, [normalizedEmail, 'deleted'], function (queryErr, result) {
      client.end()
      if (queryErr) {
        return callback(queryErr)
      }
      return callback(null, result.rowCount > 0)
    })
  })
}
