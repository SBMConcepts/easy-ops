/**
 * Auth0 Custom Email Provider Action: Delivery via Resend API
 * @param {Event} event - Email payload, recipient, and message metadata.
 */
exports.onExecuteSendEmail = async (event) => {
  const apiKey = event.secrets.RESEND_API_KEY
  const senderAddress = event.secrets.SENDER_EMAIL || 'noreply@easyops.co.za'
  const senderName = event.secrets.SENDER_NAME || 'EasyOps'
  const from = senderAddress.includes('<') ? senderAddress : `${senderName} <${senderAddress}>`

  const notification = event.notification || {}
  const to = notification.to
  const subject = notification.subject
  const html = notification.html
  const text = notification.text

  if (!apiKey) {
    console.error('RESEND_API_KEY is not configured in Custom Email Provider secrets.')
    return
  }

  if (!to || !subject || (!html && !text)) {
    console.error('Incomplete Auth0 email notification payload; skipping send.', {
      hasTo: Boolean(to),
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
        to: Array.isArray(to) ? to : [to],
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
