function remove(id, callback) {
  const { Client } = require('pg')

  const connectionString = configuration.SUPABASE_DATABASE_URL
  if (!connectionString) {
    return callback(new Error('Missing SUPABASE_DATABASE_URL in Auth0 connection settings.'))
  }

  const identifier = typeof id === 'string' ? id.trim() : ''
  if (!identifier) {
    return callback(new ValidationError('invalid_payload', 'User identifier is required.'))
  }

  const sslConfig =
    configuration.DB_SSL_REJECT_UNAUTHORIZED === 'false'
      ? { rejectUnauthorized: false }
      : { rejectUnauthorized: true }

  const client = new Client({
    connectionString,
    ssl: sslConfig,
    connectionTimeoutMillis: 5000,
  })

  let settled = false
  const done = (err, result) => {
    if (settled) return
    settled = true
    client.end().catch(() => {})
    return callback(err, result)
  }

  client.connect((connectErr) => {
    if (connectErr) return done(connectErr)

    const query = `
      DELETE FROM public.user_credentials
      WHERE id::text = $1
         OR auth0_user_id = $1
         OR auth0_user_id = ('auth0|' || $1)
         OR LOWER(email::text) = LOWER($1)
      RETURNING id;
    `

    client.query(query, [identifier], (queryErr, result) => {
      if (queryErr) return done(queryErr)
      if (!result.rows || result.rows.length === 0) {
        return done(new ValidationError('user_not_found', 'User profile not found.'))
      }
      return done(null, true)
    })
  })
}
