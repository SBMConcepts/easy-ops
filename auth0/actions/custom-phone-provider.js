const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns')

/**
 * Auth0 Custom Phone Provider Action: SMS Delivery via Amazon SNS
 * @param {Event} event - SMS message content and recipient phone number.
 */
exports.onExecuteSendPhoneNotification = async (event) => {
  const region = event.secrets.AWS_REGION || 'eu-west-1'
  const accessKeyId = event.secrets.AWS_ACCESS_KEY_ID
  const secretAccessKey = event.secrets.AWS_SECRET_ACCESS_KEY

  if (!accessKeyId || !secretAccessKey) {
    throw new Error('Missing AWS credentials in Action secrets.')
  }

  const notification = event.notification || {}
  const phoneNumber =
    typeof notification.phone_number === 'string' ? notification.phone_number.trim() : ''
  const message =
    notification.as_text ||
    (notification.code ? `Your EasyOps security code is: ${notification.code}` : '')

  if (!/^\+[1-9]\d{6,14}$/.test(phoneNumber)) {
    throw new Error('Invalid E.164 phone_number in Auth0 phone notification payload.')
  }

  if (!message) {
    throw new Error('Missing SMS body or OTP code in Auth0 phone notification payload.')
  }

  const senderId = (event.secrets.AWS_SNS_SENDER_ID || 'EasyOps').slice(0, 11)
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 5000)

  const snsClient = new SNSClient({
    region,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  })

  const messageAttributes = {
    'AWS.SNS.SMS.SMSType': {
      DataType: 'String',
      StringValue: 'Transactional',
    },
  }

  // Only attach SenderID for alphanumeric-capable destinations (skip for US/CA numeric-only routes)
  if (!phoneNumber.startsWith('+1') && senderId) {
    messageAttributes['AWS.SNS.SMS.SenderID'] = {
      DataType: 'String',
      StringValue: senderId,
    }
  }

  const command = new PublishCommand({
    PhoneNumber: phoneNumber,
    Message: message,
    MessageAttributes: messageAttributes,
  })

  try {
    const result = await snsClient.send(command, { abortSignal: controller.signal })
    console.log(`SMS OTP sent via Amazon SNS. MessageId: ${result.MessageId}`)
  } catch (err) {
    console.error('Amazon SNS SMS delivery failed:', err)
    throw err
  } finally {
    clearTimeout(timeoutId)
  }
}
