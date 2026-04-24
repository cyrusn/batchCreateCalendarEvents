require('dotenv').config()
const { google } = require('googleapis')
const path = require('path')

const SERVICE_ACCOUNT_KEY_PATH = path.join(
  process.cwd(),
  process.env.GOOGLE_API_KEY_FILENAME || '.env.key.json'
)

let cachedClient = null

async function getAuth(subject) {
  if (cachedClient && !subject) {
    return cachedClient
  }

  const adminEmail = process.env.ADMIN_EMAIL
  if (!adminEmail && !subject) {
      throw new Error('ADMIN_EMAIL is missing in .env')
  }

  const client = new google.auth.GoogleAuth({
    keyFile: SERVICE_ACCOUNT_KEY_PATH,
    scopes: [
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/calendar',
      'https://www.googleapis.com/auth/drive',
      'https://www.googleapis.com/auth/admin.directory.resource.calendar.readonly',
      'https://www.googleapis.com/auth/gmail.send'
    ],
    clientOptions: {
      subject: subject ? subject : adminEmail
    }
  })

  const authedClient = await client.getClient()
  if (!subject) {
    cachedClient = authedClient
  }
  return authedClient
}

module.exports = { getAuth }
