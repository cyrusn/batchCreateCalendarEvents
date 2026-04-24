require('dotenv').config()
const { google } = require('googleapis')
const { DateTime } = require('luxon')
const { getAuth } = require('./auth')
const { getSheetData, batchUpdateCells } = require('./googleSheet')
const { loadMappers, getResourceEmail, getTeacherEmail } = require('./mapper')

const calendar = google.calendar('v3')

// Helper to convert index 0 to 'A', 26 to 'AA', etc.
function getColLetter(colIndex) {
  let temp, letter = ''
  let index = colIndex + 1
  while (index > 0) {
    temp = (index - 1) % 26
    letter = String.fromCharCode(temp + 65) + letter
    index = (index - temp - 1) / 26
  }
  return letter
}

async function checkInstances({ calendarId, eventId, auth }) {
  try {
    const instanceResponse = await calendar.events.instances({ auth, eventId, calendarId })
    if (instanceResponse.status !== 200) throw new Error(instanceResponse.statusText)

    const items = instanceResponse.data.items || []
    const isNeedAction = items.reduce((prev, item) => {
      ;(item.attendees || []).forEach(({ email, responseStatus }) => {
        if (email == calendarId && responseStatus == 'needsAction') prev = true
      })
      return prev
    }, false)
    if (isNeedAction) return 'needsAction'

    const isDeclined = items.reduce((prev, item) => {
      ;(item.attendees || []).forEach(({ email, responseStatus }) => {
        if (email == calendarId && responseStatus == 'declined') prev = true
      })
      return prev
    }, false)
    if (isDeclined) return 'declined'
    
    return 'accepted'
  } catch (error) {
    const eventResponse = await calendar.events.get({ auth, calendarId: 'primary', eventId })
    const attendee = (eventResponse.data.attendees || []).find(a => a.email === calendarId)
    if (attendee) {
      return attendee.responseStatus === 'declined' ? 'declined' : 
             attendee.responseStatus === 'needsAction' ? 'needsAction' : 'accepted'
    }
    return 'accepted'
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function buildRequestBody(booking, resourceEmail, now) {
  const { title, remark, startDate, startTime, endTime, requireJanitor, recurranceRule, pic } = booking
  const startDateTime = `${startDate}T${startTime}:00`
  const endDateTime = `${startDate}T${endTime}:00`
  const summary = `${pic.toUpperCase()}@${booking.location} - ${title}`
  
  const attendees = [{ email: resourceEmail, resource: true }]
  if (requireJanitor === 'TRUE' || requireJanitor === true || requireJanitor === 'Y') {
    attendees.push({ displayName: 'Janitor', email: process.env.JANITOR_GROUP_CALENDAR_EMAIL })
  }

  const requestBody = {
    start: { dateTime: startDateTime, timeZone: 'Asia/Hong_Kong' },
    end: { dateTime: endDateTime, timeZone: 'Asia/Hong_Kong' },
    summary,
    description: `Last Modified (Batch Tool): ${now}\n${remark || ''}`,
    attendees,
    supportsAttachments: true,
    guestsCanModify: true
  }

  if (recurranceRule) {
    requestBody['recurrence'] = [recurranceRule]
  }
  return requestBody
}

async function processRow({ booking, spreadsheetId, range, auth, cols, sheetName, now }) {
  if (!booking.title && !booking.eventId) return // Skip entirely blank rows

  const isUpdFlag = booking.isUpdate === true || String(booking.isUpdate).toUpperCase() === 'TRUE'
  const isDelFlag = booking.isDelete === true || String(booking.isDelete).toUpperCase() === 'TRUE'
  const hasEventId = booking.eventId && String(booking.eventId).trim() !== ''
  const hasCalendarId = booking.calendarId && String(booking.calendarId).trim() !== ''

  let action = 'SKIP'
  if (isDelFlag) {
    action = 'DELETE'
  } else if (isUpdFlag) {
    if (!hasEventId && !hasCalendarId) {
      action = 'INSERT'
    } else if (hasEventId && hasCalendarId) {
      action = 'UPDATE'
    } else {
      console.warn(`Row ${booking.rowNumber}: Invalid state. isUpdate is true, but eventId/calendarId are partially missing. Skipping.`)
      return
    }
  }

  if (action === 'SKIP') return

  const updates = []
  const addUpdate = (colIndex, val) => {
    if (colIndex !== -1) {
      updates.push({ range: `${sheetName}!${getColLetter(colIndex)}${booking.rowNumber}`, value: val })
    }
  }

  try {
    if (action === 'DELETE') {
      if (hasEventId && hasCalendarId) {
        console.log(`Deleting event: ${booking.title} (Event ID: ${booking.eventId})`)
        const privateAuth = await getAuth(booking.calendarId)
        try {
          await calendar.events.delete({
            auth: privateAuth,
            calendarId: 'primary',
            eventId: booking.eventId
          })
        } catch (delErr) {
          console.warn(`Note: Event could not be deleted (might already be deleted): ${delErr.message}`)
        }
      } else {
        console.log(`Row ${booking.rowNumber} marked for delete, but no eventId/calendarId found. Clearing IDs anyway.`)
      }
      
      // Clear ONLY the control flags and IDs, keeping the row data (title, location, etc.) intact
      addUpdate(cols.isDelete, '')
      addUpdate(cols.isUpdate, '')
      addUpdate(cols.eventId, '')
      addUpdate(cols.calendarId, '')
      addUpdate(cols.status, 'Deleted')
    }

    if (action === 'INSERT' || action === 'UPDATE') {
      const resourceEmail = await getResourceEmail(booking.location)
      const picEmail = booking.calendarId || await getTeacherEmail(booking.pic) // Use saved calendarId for updates
      
      if (!resourceEmail) throw new Error(`Resource email not found: ${booking.location}`)
      if (!picEmail) throw new Error(`Teacher email not found: ${booking.pic}`)

      const privateAuth = await getAuth(picEmail)
      const requestBody = buildRequestBody(booking, resourceEmail, now)

      let eventId = booking.eventId

      if (action === 'INSERT') {
        console.log(`Inserting: ${booking.title} for ${picEmail} at ${booking.location}`)
        
        // Check FreeBusy for insert
        const freebusy = await calendar.freebusy.query({
          auth,
          requestBody: {
            timeMin: new Date(`${booking.startDate}T${booking.startTime}:00.000+08:00`),
            timeMax: new Date(`${booking.startDate}T${booking.endTime}:00.000+08:00`),
            items: [{ id: resourceEmail }],
            calendarExpansionMax: 50
          }
        })
        if (freebusy.data.calendars[resourceEmail].busy.length > 0) throw new Error('Resource is not available')

        const response = await calendar.events.insert({
          auth: privateAuth, calendarId: 'primary', requestBody
        })
        eventId = response.data.id
      } else if (action === 'UPDATE') {
        console.log(`Updating: ${booking.title} for ${picEmail} at ${booking.location}`)
        await calendar.events.update({
          auth: privateAuth, calendarId: 'primary', eventId, requestBody
        })
      }

      // Wait for resource acceptance
      let attendeesStatus = await checkInstances({ eventId, calendarId: resourceEmail, auth })
      let attempts = 0
      while (attendeesStatus == 'needsAction' && attempts < 10) {
        await sleep(1500)
        attendeesStatus = await checkInstances({ eventId, calendarId: resourceEmail, auth })
        attempts++
      }

      if (attendeesStatus == 'declined') {
        if (action === 'INSERT') {
          await calendar.events.delete({ auth: privateAuth, calendarId: 'primary', eventId })
        }
        throw new Error('Resource declined the event')
      }

      console.log(`Success: ${action} completed for row ${booking.rowNumber}.`)
      
      // Update Spreadsheet state
      addUpdate(cols.isUpdate, '')
      if (action === 'INSERT') {
        addUpdate(cols.eventId, eventId)
        addUpdate(cols.calendarId, picEmail) // Save the PIC who owns the event
      }
      addUpdate(cols.status, 'Success')
    }

    if (updates.length > 0) {
      await batchUpdateCells(spreadsheetId, updates)
    }

  } catch (error) {
    console.error(`Failed to process row ${booking.rowNumber} (${action}):`, error.message)
    addUpdate(cols.status, `Error: ${error.message}`)
    await batchUpdateCells(spreadsheetId, updates)
  }
}

async function main() {
  const spreadsheetId = process.env.SPREADSHEET_ID
  const range = process.env.SPREADSHEET_RANGE

  if (!spreadsheetId) return console.error('SPREADSHEET_ID not found in .env')

  console.log('Loading mappers...')
  await loadMappers()

  const data = await getSheetData(spreadsheetId, range)
  console.log(`Found ${data.length} potential bookings.`)

  const auth = await getAuth()
  const response = await google.sheets('v4').spreadsheets.values.get({
    auth, spreadsheetId, range: range.split('!')[0] + '!1:1'
  })
  
  const headers = response.data.values[0]
  const getIdx = (name) => headers.findIndex(h => h && h.toLowerCase() === name.toLowerCase())
  
  const cols = {
    isUpdate: getIdx('isupdate'),
    isDelete: getIdx('isdelete'),
    eventId: getIdx('eventid'),
    calendarId: getIdx('calendarid'), // Will store picEmail as the owning calendar
    status: getIdx('status')
  }

  // Ensure all required columns exist
  for (const [key, idx] of Object.entries(cols)) {
    if (idx === -1) console.warn(`Warning: Column '${key}' not found in headers. Please add it to your spreadsheet.`)
  }

  const sheetName = range.split('!')[0]
  const now = DateTime.now().setZone('Asia/Hong_Kong').toFormat('yyyy-MM-dd HH:mm:ss')

  const CONCURRENCY_LIMIT = parseInt(process.env.CONCURRENCY_LIMIT, 10) || 5
  const pool = new Set()

  for (let i = 0; i < data.length; i++) {
    const booking = data[i]
    
    // Create task
    const task = (async () => {
      await processRow({ booking, spreadsheetId, range, auth, cols, sheetName, now })
    })()
    
    // Add to pool
    pool.add(task)
    task.finally(() => pool.delete(task))

    // If pool is full, wait for at least one to finish
    if (pool.size >= CONCURRENCY_LIMIT) {
      await Promise.race(pool)
    }
  }
  
  // Wait for all remaining tasks
  await Promise.all(pool)
}

main()
