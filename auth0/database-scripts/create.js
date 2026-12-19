function create(user, callback) {
  const { Client } = require('pg')
  const bcrypt = require('bcrypt')

  const connectionString = configuration.SUPABASE_DATABASE_URL
  if (!connectionString) {
    return callback(new Error('Missing SUPABASE_DATABASE_URL in Auth0 connection settings.'))
  }

  const normalizedEmail = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : ''
  const password = typeof user?.password === 'string' ? user.password : ''

  if (!normalizedEmail || !password) {
    return callback(new ValidationError('invalid_payload', 'Email and password are required.'))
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
  const done = (err, profile) => {
    if (settled) return
    settled = true
    client.end().catch(() => {})
    return callback(err, profile)
  }

  const givenName = typeof user.given_name === 'string' ? user.given_name.trim() : ''
  const familyName = typeof user.family_name === 'string' ? user.family_name.trim() : ''
  const userName =
    (typeof user.name === 'string' && user.name.trim()) ||
    `${givenName} ${familyName}`.trim() ||
    normalizedEmail

  bcrypt.hash(password, 12, (hashErr, hash) => {
    if (hashErr) {
      return done(hashErr)
    }

    client.connect((connectErr) => {
      if (connectErr) {
        return done(connectErr)
      }

      const query = `
        INSERT INTO user_credentials (
          email,
          password_hash,
          email_verified,
          name,
          created_at,
          updated_at
        )
        VALUES ($1, $2, false, $3, NOW(), NOW())
        RETURNING id, email, name, email_verified;
      `

      client.query(query, [normalizedEmail, hash, userName], (queryErr, result) => {
        if (queryErr) {
          if (queryErr.code === '23505') {
            return done(
              new ValidationError('user_exists', 'A user with this email address already exists.')
            )
          }
          return done(queryErr)
        }

        const newUser = result.rows[0]
        return done(null, {
          user_id: String(newUser.id),
          email: newUser.email,
          email_verified: Boolean(newUser.email_verified),
          name: newUser.name,
        })
      })
    })
  })
}
