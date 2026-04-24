const { google } = require('googleapis')
const { getAuth } = require('./auth')

const sheets = google.sheets('v4')

function convertRowsToCollection(rows) {
  if (!rows || rows.length === 0) return []
  const headers = rows.shift()
  return rows.map((row, index) => {
    const data = row.reduce((prev, cell, n) => {
      return { ...prev, [headers[n]]: cell }
    }, {})
    data.rowNumber = index + 2 // +1 for 1-based index, +1 for header row
    return data
  })
}

async function getSheetData(spreadsheetId, range) {
  try {
    const auth = await getAuth()
    const response = await sheets.spreadsheets.values.get({
      auth,
      spreadsheetId,
      range,
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'FORMATTED_STRING'
    })

    const rows = response.data.values
    return convertRowsToCollection(rows)
  } catch (error) {
    console.error('Error fetching data from Google Sheets:', error)
    throw error
  }
}

async function updateCell(spreadsheetId, range, value) {
  try {
    const auth = await getAuth()
    await sheets.spreadsheets.values.update({
      auth,
      spreadsheetId,
      range,
      valueInputOption: 'USER_ENTERED',
      resource: {
        values: [[value]]
      }
    })
  } catch (error) {
    console.error('Error updating cell in Google Sheets:', error)
  }
}

async function batchUpdateCells(spreadsheetId, updates) {
  try {
    const auth = await getAuth()
    const data = updates.map(u => ({
      range: u.range,
      values: [[u.value]]
    }))
    
    await sheets.spreadsheets.values.batchUpdate({
      auth,
      spreadsheetId,
      resource: {
        valueInputOption: 'USER_ENTERED',
        data: data
      }
    })
  } catch (error) {
    console.error('Error batch updating cells in Google Sheets:', error)
  }
}

module.exports = {
  getSheetData,
  updateCell,
  batchUpdateCells
}
