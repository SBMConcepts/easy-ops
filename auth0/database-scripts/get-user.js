function getByEmail(email, callback) {
  const { Client } = require('pg')

  const connectionString = configuration.SUPABASE_DATABASE_URL
  if (!connectionString) {
    return callback(new Error('Missing SUPABASE_DATABASE_URL in Auth0 connection settings.'))
  }

  if (typeof email !== 'string' || !email.trim()) {
    return callback(null, null)
  }

  const normalizedEmail = email.trim().toLowerCase()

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
  const done = (err, profile) => {
    if (settled) return
    settled = true
    client.end().catch(() => {})
    return callback(err, profile)
  }

  client.connect((connectErr) => {
    if (connectErr) {
      return done(connectErr)
    }

    const query = `
      SELECT
        u.id,
        u.email,
        u.email_verified,
        u.name,
        om.org_id,
        om.role
      FROM user_credentials u
      LEFT JOIN LATERAL (
        SELECT org_id, role
        FROM org_members
        WHERE user_id = u.id
        ORDER BY created_at ASC NULLS LAST
        LIMIT 1
      ) om ON true
      WHERE LOWER(u.email) = $1
      LIMIT 1;
    `

    client.query(query, [normalizedEmail], (queryErr, result) => {
      if (queryErr) {
        return done(queryErr)
      }

      if (!result.rows || result.rows.length === 0) {
        return done(null, null)
      }

      const user = result.rows[0]
      return done(null, {
        user_id: String(user.id),
        email: user.email,
        email_verified: Boolean(user.email_verified),
        name: user.name || user.email,
        app_metadata: {
          default_org_id: user.org_id || null,
          role: user.role || 'member',
        },
      })
    })
  })
}
