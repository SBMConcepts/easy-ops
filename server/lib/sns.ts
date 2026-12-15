import { SNSClient, PublishCommand } from '@aws-sdk/client-sns'
import { E164_RE } from './phone.js'

let _client: SNSClient | undefined

function client(): SNSClient {
  if (_client) return _client

  const region = process.env.AWS_REGION
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY
  if (!region || !accessKeyId || !secretAccessKey) {
    throw new Error(
      'Missing AWS_REGION/AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY environment variable(s) for SMS sending.'
    )
  }

  _client = new SNSClient({ region, credentials: { accessKeyId, secretAccessKey } })
  return _client
}

export async function sendSms(phoneNumber: string, message: string): Promise<void> {
  if (!E164_RE.test(phoneNumber)) {
    throw new Error('Recipient phone number must be in E.164 format.')
  }
  if (!message.trim()) {
    throw new Error('SMS message body cannot be empty.')
  }

  const senderId = process.env.AWS_SNS_SENDER_ID

  await client().send(
    new PublishCommand({
      PhoneNumber: phoneNumber,
      Message: message,
      MessageAttributes: {
        'AWS.SNS.SMS.SMSType': { DataType: 'String', StringValue: 'Transactional' },
        ...(senderId
          ? { 'AWS.SNS.SMS.SenderID': { DataType: 'String', StringValue: senderId } }
          : {}),
      },
    })
  )
}
