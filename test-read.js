require('dotenv').config()
const { getSheetData } = require('./googleSheet')

async function test() {
  const spreadsheetId = process.env.SPREADSHEET_ID
  const range = process.env.SPREADSHEET_RANGE
  console.log(`Reading from Spreadsheet: ${spreadsheetId}`)
  console.log(`Range: ${range}`)
  
  try {
    const data = await getSheetData(spreadsheetId, range)
    console.log(`Successfully read ${data.length} rows.`)
    if (data.length > 0) {
      console.log('First row sample:', JSON.stringify(data[0], null, 2))
    }
  } catch (error) {
    console.error('Failed to read spreadsheet:', error)
  }
}

test()
