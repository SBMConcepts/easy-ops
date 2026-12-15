/**
 * Auth0 Custom Phone Provider Action
 * Trigger: custom-phone-provider
 *
 * Delivers transactional SMS notifications (OTP / MFA) via Amazon SNS.
 *
 * Required Secrets:
 *   AWS_ACCESS_KEY_ID
 *   AWS_SECRET_ACCESS_KEY
 *   AWS_REGION
 * Optional Secrets:
 *   AWS_SNS_SENDER_ID
 */

const { SNSClient, PublishCommand } = require('@aws-sdk/client-sns')

exports.onExecuteCustomPhoneProvider = async (event, api) => {
  const notification = event.notification || {}
  if (notification.delivery_method !== 'text') {
    return
  }

  const region = event.secrets && event.secrets.AWS_REGION
  const accessKeyId = event.secrets && event.secrets.AWS_ACCESS_KEY_ID
  const secretAccessKey = event.secrets && event.secrets.AWS_SECRET_ACCESS_KEY

  if (!region || !accessKeyId || !secretAccessKey) {
    console.error('[custom-phone-provider] Missing AWS SNS credentials in secrets')
    api.notification.drop('SMS provider secrets are not configured')
    return
  }

  const phoneNumber = notification.recipient
  const message = notification.as_text || notification.text
  if (!phoneNumber || !message) {
    console.error('[custom-phone-provider] Missing recipient or message body')
    api.notification.drop('Missing SMS recipient or message body')
    return
  }

  const client = new SNSClient({
    region,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  })

  const messageAttributes = {
    'AWS.SNS.SMS.SMSType': { DataType: 'String', StringValue: 'Transactional' },
  }
  if (event.secrets && event.secrets.AWS_SNS_SENDER_ID) {
    messageAttributes['AWS.SNS.SMS.SenderID'] = {
      DataType: 'String',
      StringValue: event.secrets.AWS_SNS_SENDER_ID,
    }
  }

  try {
    await client.send(
      new PublishCommand({
        PhoneNumber: phoneNumber,
        Message: message,
        MessageAttributes: messageAttributes,
      }),
      { abortSignal: AbortSignal.timeout(5000) }
    )
  } catch (err) {
    console.error(
      '[custom-phone-provider] SNS publish failed:',
      err && err.message ? err.message : err
    )
    api.notification.retry(err && err.message ? err.message : 'SNS publish failed')
  }
}
