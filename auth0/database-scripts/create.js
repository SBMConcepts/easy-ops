function create(user, callback) {
  const { Client } = require('pg')
  const bcrypt = require('bcrypt')
  const crypto = require('crypto')

  const connectionString = configuration.SUPABASE_DATABASE_URL
  if (!connectionString) {
    return callback(new Error('Missing SUPABASE_DATABASE_URL in Auth0 connection settings.'))
  }

  const normalizedEmail = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : ''
  const password = typeof user?.password === 'string' ? user.password : ''
  const orgId =
    (typeof user?.user_metadata?.org_id === 'string' && user.user_metadata.org_id.trim()) ||
    (typeof configuration.DEFAULT_ORG_ID === 'string' && configuration.DEFAULT_ORG_ID.trim()) ||
    ''

  if (!normalizedEmail || !password) {
    return callback(new ValidationError('invalid_payload', 'Email and password are required.'))
  }

  if (!orgId) {
    return callback(
      new Error('Missing org_id (user_metadata.org_id or DEFAULT_ORG_ID configuration).')
    )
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
  const fullName =
    (typeof user.name === 'string' && user.name.trim()) ||
    `${givenName} ${familyName}`.trim() ||
    normalizedEmail

  const rawId = crypto.randomUUID()
  const auth0UserId = `auth0|${rawId}`

  bcrypt.hash(password, 12, async (hashErr, hash) => {
    if (hashErr) return done(hashErr)

    try {
      await client.connect()
      await client.query('BEGIN')

      // 1. Insert canonical user first to satisfy user_credentials FK
      await client.query(
        `INSERT INTO public.users (
           auth0_user_id, auth0_org_id, email, full_name, first_name, last_name, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
         ON CONFLICT (auth0_user_id) DO NOTHING;`,
        [auth0UserId, orgId, normalizedEmail, fullName, givenName, familyName]
      )

      // 2. Insert tenant-scoped credentials
      const result = await client.query(
        `INSERT INTO public.user_credentials (
           auth0_user_id,
           auth0_org_id,
           email,
           password_hash,
           email_verified,
           full_name,
           first_name,
           last_name,
           identity_provider,
           created_at,
           updated_at
         )
         VALUES ($1, $2, $3, $4, false, $5, $6, $7, 'auth0', NOW(), NOW())
         RETURNING id, auth0_user_id, email::text AS email, full_name, email_verified;`,
        [auth0UserId, orgId, normalizedEmail, hash, fullName, givenName, familyName]
      )

      await client.query('COMMIT')

      const newUser = result.rows[0]
      return done(null, {
        user_id: rawId,
        email: newUser.email,
        email_verified: Boolean(newUser.email_verified),
        name: newUser.full_name,
      })
    } catch (queryErr) {
      await client.query('ROLLBACK').catch(() => {})
      if (queryErr && queryErr.code === '23505') {
        return done(
          new ValidationError('user_exists', 'A user with this email address already exists.')
        )
      }
      return done(queryErr)
    }
  })
}
