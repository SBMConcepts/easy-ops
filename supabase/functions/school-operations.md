# School operations function configuration

Configure these values as Supabase Edge Function secrets before using MIS
credentials or telematics ingestion:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_JWT_SECRET`
- `SCHOOL_MIS_ENCRYPTION_KEY` — at least 32 characters; keep stable because
  stored credentials cannot be decrypted after changing it.
- `TELEMATICS_CARTRACK_WEBHOOK_SECRET`
- `TELEMATICS_NETSTAR_WEBHOOK_SECRET`
- `TELEMATICS_TRACKER_WEBHOOK_SECRET`
- `TELEMATICS_MIX_TELEMATICS_WEBHOOK_SECRET`

The telematics endpoint has JWT verification disabled in `config.toml` because
it authenticates the raw request body with an HMAC-SHA256 signature. Send a
normalized JSON payload containing `provider`, `unit_id`, `latitude`,
`longitude`, `speed_kmh`, and an optional ISO-8601 `event_at`. Sign the exact
request bytes using the matching provider secret and send the lower-case hex
digest in `X-EasyOps-Signature` (or `sha256=<digest>`). Provider-specific
webhook formats must be normalized by the provider integration before delivery.

Campus check-in requests use device coordinates only for geofence validation;
the exact coordinates are not stored. The attendance row records the matched
campus zone. Pre-trip signature images are hashed for audit and are not retained.

Education Connect currently supports Ed-admin attendance CSV export and generic
direct-API CSV delivery. Other providers can be configured and connection-tested,
but their provider-specific data adapters, SFTP transfers, and scheduled sync
workers are not implemented. The current attendance model contains daily
aggregates rather than clock events, so the Ed-admin CSV leaves check-in and
check-out time columns blank.
