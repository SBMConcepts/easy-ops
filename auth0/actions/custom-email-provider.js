/**
 * Auth0 Custom Email Provider Action: Delivery via Resend API
 * @param {Event} event - Email payload, recipient, and message metadata.
 */
exports.onExecuteSendEmail = async (event) => {
  const apiKey = event.secrets.RESEND_API_KEY?.trim()
  const senderAddress = (event.secrets.SENDER_EMAIL || 'noreply@easyops.co.za').trim()
  const senderName = (event.secrets.SENDER_NAME || 'EasyOps').trim()
  const from = senderAddress.includes('<') ? senderAddress : `${senderName} <${senderAddress}>`

  const notification = event.notification || {}
  const rawTo = notification.to
  const recipients = (Array.isArray(rawTo) ? rawTo : [rawTo])
    .map((addr) => (typeof addr === 'string' ? addr.trim() : ''))
    .filter(Boolean)

  const subject = typeof notification.subject === 'string' ? notification.subject.trim() : ''
  const html = notification.html
  const text = notification.text

  if (!apiKey) {
    console.error('RESEND_API_KEY is not configured in Custom Email Provider secrets.')
    return
  }

  if (recipients.length === 0 || !subject || (!html && !text)) {
    console.error('Incomplete Auth0 email notification payload; skipping send.', {
      recipientCount: recipients.length,
      hasSubject: Boolean(subject),
      hasHtml: Boolean(html),
      hasText: Boolean(text),
    })
    return
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 5000)

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: recipients,
        subject,
        ...(html ? { html } : {}),
        ...(text ? { text } : {}),
        tags: [
          ...(notification.message_type
            ? [{ name: 'auth0_message_type', value: String(notification.message_type) }]
            : []),
        ],
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '')
      console.error(`Resend email delivery failed (${response.status}): ${errorBody}`)
    }
  } catch (err) {
    console.error('Error sending email via Resend:', err)
  } finally {
    clearTimeout(timeoutId)
  }
}
