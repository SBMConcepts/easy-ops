function login(email, password, callback) {
  const { Client } = require('pg')
  const bcrypt = require('bcrypt')

  const connectionString = configuration.SUPABASE_DATABASE_URL
  if (!connectionString) {
    return callback(new Error('Missing SUPABASE_DATABASE_URL in Auth0 connection settings.'))
  }

  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    return callback(new WrongUsernameOrPasswordError(email || '', 'Invalid email or password.'))
  }

  const normalizedEmail = email.trim().toLowerCase()

  // Prefer strict TLS verification; only relax if your Auth0 sandbox lacks the CA chain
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
        u.password_hash,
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
        return done(new WrongUsernameOrPasswordError(normalizedEmail, 'Invalid email or password.'))
      }

      const user = result.rows[0]

      if (!user.password_hash) {
        return done(new WrongUsernameOrPasswordError(normalizedEmail, 'Invalid email or password.'))
      }

      bcrypt.compare(password, user.password_hash, (bcryptErr, isValid) => {
        if (bcryptErr) {
          return done(bcryptErr)
        }

        if (!isValid) {
          return done(
            new WrongUsernameOrPasswordError(normalizedEmail, 'Invalid email or password.')
          )
        }

        return done(null, {
          user_id: user.id.toString(),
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
  })
}
