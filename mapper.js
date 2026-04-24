require('dotenv').config()
const { google } = require('googleapis')
const { getAuth } = require('./auth')

let resourceMap = null

async function loadMappers() {
  const auth = await getAuth()
  
  // Load Resource Calendars
  const admin = google.admin('directory_v1')
  const resourcesResponse = await admin.resources.calendars.list({
    auth,
    customer: 'my_customer'
  })
  
  resourceMap = {}
  resourcesResponse.data.items.forEach(item => {
    // Map both name and email for easy lookup
    resourceMap[item.resourceName] = item.resourceEmail
    resourceMap[item.resourceEmail] = item.resourceEmail
  })
}

async function getResourceEmail(name) {
  if (!resourceMap) await loadMappers()
  return resourceMap[name] || null
}

async function getTeacherEmail(initial) {
  if (!initial) return null
  const format = process.env.TEACHER_EMAIL_FORMAT
  if (!format) {
    throw new Error('TEACHER_EMAIL_FORMAT is missing in .env')
  }
  return format.replace('{pic}', initial.toLowerCase())
}

module.exports = {
  loadMappers,
  getResourceEmail,
  getTeacherEmail
}
