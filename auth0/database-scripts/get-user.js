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
    if (connectErr) return done(connectErr)

    const query = `
      SELECT
        u.id,
        u.auth0_user_id,
        u.auth0_org_id,
        u.email::text AS email,
        u.email_verified,
        u.full_name,
        om.auth0_org_id AS member_org_id,
        om.role
      FROM public.user_credentials u
      LEFT JOIN LATERAL (
        SELECT auth0_org_id, role
        FROM public.org_members
        WHERE auth0_user_id = u.auth0_user_id
        ORDER BY created_at ASC NULLS LAST
        LIMIT 1
      ) om ON true
      WHERE LOWER(u.email::text) = $1
      ORDER BY u.created_at ASC
      LIMIT 1;
    `

    client.query(query, [normalizedEmail], (queryErr, result) => {
      if (queryErr) return done(queryErr)
      if (!result.rows || result.rows.length === 0) {
        return done(null, null)
      }

      const user = result.rows[0]
      const rawUserId = (user.auth0_user_id || String(user.id)).replace(/^auth0\|/, '')
      return done(null, {
        user_id: rawUserId,
        email: user.email,
        email_verified: Boolean(user.email_verified),
        name: user.full_name || user.email,
        app_metadata: {
          default_org_id: user.member_org_id || user.auth0_org_id || null,
          role: user.role || 'member',
        },
      })
    })
  })
}
