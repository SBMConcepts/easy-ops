/**
 * Auth0 Custom Database — LOGIN script (MANDATORY)
 * Connection: Username-Password-Authentication (custom database)
 *
 * `identifier` may be an email OR a phone number (Flexible Identifiers).
 * Only password credentials (identity_provider = 'auth0') are considered.
 *
 * Sandbox globals used: configuration, WrongUsernameOrPasswordError.
 */
function login(identifier, password, callback) {
  const bcrypt = require('bcrypt')
  const { Client } = require('pg')

  const connectionString = configuration.SUPABASE_DATABASE_URL
  if (!connectionString) {
    return callback(new Error('SUPABASE_DATABASE_URL is not configured for this connection.'))
  }

  const normalized = String(identifier || '').trim()
  if (!normalized || !password) {
    return callback(new WrongUsernameOrPasswordError(identifier))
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
      'SELECT id, auth0_org_id, auth0_user_id, email, mobile_number, full_name, password_hash, ' +
      'email_verified, phone_verified, status ' +
      'FROM public.user_credentials WHERE (lower(email) = lower($1) OR mobile_number = $1) ' +
      "AND identity_provider = 'auth0' AND password_hash IS NOT NULL LIMIT 1"

    client.query(sql, [normalized], function (queryErr, result) {
      if (queryErr) {
        client.end()
        return callback(queryErr)
      }

      const row = result.rows[0]

      // Never reveal whether the identifier exists or whether the account is blocked.
      if (!row || row.status !== 'active') {
        client.end()
        return callback(new WrongUsernameOrPasswordError(identifier))
      }

      bcrypt.compare(password, row.password_hash, function (cmpErr, isValid) {
        client.end()
        if (cmpErr) {
          return callback(cmpErr)
        }
        if (!isValid) {
          return callback(new WrongUsernameOrPasswordError(identifier))
        }

        return callback(null, {
          user_id: row.id,
          auth0_org_id: row.auth0_org_id,
          auth0_user_id: row.auth0_user_id,
          name: row.full_name || undefined,
          email: row.email || undefined,
          email_verified: row.email_verified === true,
          phone_number: row.mobile_number || undefined,
          phone_verified: row.phone_verified === true,
        })
      })
    })
  })
}
