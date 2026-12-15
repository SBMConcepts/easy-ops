/**
 * Auth0 Custom Database — DELETE script (delete user)
 * Connection: Username-Password-Authentication (custom database)
 *
 * Deletes via public.users so FK cascades remove user_credentials and org_members
 * without leaving an orphaned PII row.
 *
 * Sandbox globals used: configuration.
 */
function remove(id, callback) {
  const { Client } = require('pg')

  const connectionString = configuration.SUPABASE_DATABASE_URL
  if (!connectionString) {
    return callback(new Error('SUPABASE_DATABASE_URL is not configured for this connection.'))
  }

  const normalizedId = String(id || '')
    .replace(/^auth0\|/, '')
    .trim()
  if (!normalizedId) {
    return callback(null)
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
      'DELETE FROM public.users ' +
      'WHERE auth0_user_id = (SELECT auth0_user_id FROM public.user_credentials WHERE id = $1)'

    client.query(sql, [normalizedId], function (queryErr) {
      client.end()
      if (queryErr) {
        return callback(queryErr)
      }
      return callback(null)
    })
  })
}
