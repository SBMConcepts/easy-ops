/**
 * Auth0 Custom Database — CREATE script (user signup)
 * Connection: Username-Password-Authentication (custom database)
 *
 * Requires an active, unrevoked, unexpired invitation in public.invitations.
 * Provisions public.users, public.user_credentials, and public.org_members atomically.
 *
 * Sandbox globals used: configuration, ValidationError.
 */
function create(user, callback) {
  const bcrypt = require('bcrypt')
  const { Client } = require('pg')

  const connectionString = configuration.SUPABASE_DATABASE_URL
  if (!connectionString) {
    return callback(new Error('SUPABASE_DATABASE_URL is not configured for this connection.'))
  }

  const email = user.email ? String(user.email).trim().toLowerCase() : null
  const phoneNumber = user.phone_number ? String(user.phone_number).trim() : null
  if (!email && !phoneNumber) {
    return callback(new ValidationError('invalid_input', 'An email or phone number is required.'))
  }
  if (!user.password) {
    return callback(new ValidationError('invalid_input', 'A password is required.'))
  }

  let dsn
  try {
    dsn = new URL(connectionString)
  } catch (e) {
    return callback(new Error('SUPABASE_DATABASE_URL is malformed.'))
  }

  const rejectUnauthorized =
    String(configuration.DB_SSL_REJECT_UNAUTHORIZED || '').toLowerCase() === 'true'

  bcrypt.hash(user.password, 12, function (hashErr, passwordHash) {
    if (hashErr) {
      return callback(hashErr)
    }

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

      const inviteSql =
        'SELECT auth0_org_id, role, phone_number FROM public.invitations ' +
        'WHERE (($1::text IS NOT NULL AND lower(email) = $1) OR ($2::text IS NOT NULL AND phone_number = $2)) ' +
        'AND accepted_at IS NULL AND revoked_at IS NULL ' +
        'AND expires_at > now() ORDER BY created_at DESC LIMIT 1'

      client.query(inviteSql, [email, phoneNumber], function (inviteErr, inviteResult) {
        if (inviteErr) {
          client.end()
          return callback(inviteErr)
        }

        const invite = inviteResult && inviteResult.rows && inviteResult.rows[0]
        if (!invite) {
          client.end()
          return callback(
            new ValidationError('no_invitation', 'An invitation is required to sign up.')
          )
        }

        const dbMobileNumber = phoneNumber || invite.phone_number || null
        const dbPhoneVerified = !!dbMobileNumber
        const fullName = String(user.name || user.nickname || '').trim()

        const provisionSql =
          'WITH gen AS (SELECT gen_random_uuid() AS cred_id), ' +
          'new_user AS (' +
          '  INSERT INTO public.users (auth0_user_id, auth0_org_id, email, mobile_number, full_name) ' +
          "  SELECT 'auth0|' || gen.cred_id::text, $3, $1, $7, $5 FROM gen " +
          '  RETURNING auth0_user_id' +
          '), ' +
          'new_cred AS (' +
          '  INSERT INTO public.user_credentials ' +
          '    (id, auth0_user_id, auth0_org_id, email, mobile_number, full_name, password_hash, ' +
          '     email_verified, phone_verified, status, identity_provider) ' +
          '  SELECT gen.cred_id, new_user.auth0_user_id, $3, $1, $7, $5, $4, ' +
          '    ($1::text IS NOT NULL), $8, ' +
          "    'active', 'auth0' FROM gen, new_user " +
          '  RETURNING id, auth0_user_id' +
          '), ' +
          'new_member AS (' +
          '  INSERT INTO public.org_members (auth0_org_id, auth0_user_id, full_name, role, status, joined_at) ' +
          "  SELECT $3, new_cred.auth0_user_id, $5, $6, 'active', now() FROM new_cred " +
          '  ON CONFLICT (auth0_org_id, auth0_user_id) ' +
          "  DO UPDATE SET status = 'active', full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), org_members.full_name) " +
          '  RETURNING id' +
          '), ' +
          'accept_invite AS (' +
          '  UPDATE public.invitations SET accepted_at = now(), accepted_member_id = (SELECT id FROM new_member) ' +
          '  WHERE auth0_org_id = $3 ' +
          '  AND (($1::text IS NOT NULL AND lower(email) = $1) OR ($2::text IS NOT NULL AND phone_number = $2)) ' +
          '  AND accepted_at IS NULL AND revoked_at IS NULL' +
          ') ' +
          'SELECT id, auth0_user_id FROM new_cred'

        client.query(
          provisionSql,
          [
            email,
            phoneNumber,
            invite.auth0_org_id,
            passwordHash,
            fullName,
            invite.role,
            dbMobileNumber,
            dbPhoneVerified,
          ],
          function (queryErr, result) {
            client.end()
            if (queryErr) {
              if (queryErr.code === '23505') {
                return callback(
                  new ValidationError(
                    'user_exists',
                    'A user with this email or phone number already exists.'
                  )
                )
              }
              return callback(queryErr)
            }
            const row = result && result.rows && result.rows[0]
            return callback(null, {
              user_id: row && row.id,
              auth0_org_id: invite.auth0_org_id,
              auth0_user_id: row && row.auth0_user_id,
              name: fullName || undefined,
              email: email || undefined,
              email_verified: !!email,
              phone_number: dbMobileNumber || undefined,
              phone_verified: dbPhoneVerified,
            })
          }
        )
      })
    })
  })
}
