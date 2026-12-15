/**
 * Auth0 Custom Email Provider Action
 * Trigger: custom-email-provider
 *
 * Sends Auth0's rendered email (verification, password reset, MFA, etc.) via Resend.
 * Supports Auth0's canonical `event.notification` fields (`to`, `html`, `text`, `from`)
 * as well as legacy/test aliases (`recipient`, `as_html`, `as_text`).
 *
 * Required Secrets:
 *   RESEND_API_KEY   Resend API key (sending access)
 *   EMAIL_FROM       Verified sender, e.g. "EasyOps <no-reply@easyops.co.za>"
 */

async function fetchWithTimeout(url, options, timeoutMs = 5000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

exports.onExecuteCustomEmailProvider = async (event, api) => {
  const apiKey = event.secrets && event.secrets.RESEND_API_KEY
  const notification = event.notification || {}
  const from = (event.secrets && event.secrets.EMAIL_FROM) || notification.from
  const to = notification.to || notification.recipient
  const subject = notification.subject
  const html = notification.html || notification.as_html
  const text = notification.text || notification.as_text

  if (!apiKey || !from) {
    console.error('[custom-email-provider] Missing RESEND_API_KEY or EMAIL_FROM secret')
    api.notification.drop('Email provider secrets are not configured')
    return
  }

  if (!to) {
    console.error('[custom-email-provider] Missing recipient address on notification')
    api.notification.drop('Missing recipient email address')
    return
  }

  let response
  try {
    response = await fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        ...(html ? { html } : {}),
        ...(text ? { text } : {}),
      }),
    })
  } catch (err) {
    console.error(
      '[custom-email-provider] Resend request failed:',
      err && err.message ? err.message : err
    )
    api.notification.retry('Resend request failed')
    return
  }

  if (response.ok) return

  const detail = await response.text().catch(() => '')
  console.error(`[custom-email-provider] Resend ${response.status}:`, detail)

  if (response.status === 429 || response.status >= 500) {
    api.notification.retry(`Resend returned ${response.status}`)
  } else {
    api.notification.drop(`Resend rejected the email (${response.status})`)
  }
}
