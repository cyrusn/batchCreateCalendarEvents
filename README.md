# Batch Calendar Event Creator

A specialized tool for batch managing Google Calendar events directly from a Google Spreadsheet. This tool uses Google Workspace Impersonation to ensure that the teacher (PIC) is the actual owner of the calendar events.

## Features

- **Batch Operations**: Create, Update, and Delete multiple events in one run.
- **PIC Ownership**: Events are created on behalf of the teacher (PIC) using their initials (e.g., `ABC` -> `prefixabc@example.com`).
- **Resource Management**: Automatically books rooms/resources (e.g., Hall, 101) and verifies availability.
- **Recurrence Support**: Full support for `RRULE` and `RDATE` recurrence strings.
- **Smart Sync**: Uses specific status columns (`isUpdate`, `isDelete`) to prevent accidental duplicates.

## Prerequisites

1. **Service Account**: A Google Service Account JSON key with Domain-Wide Delegation.
2. **Environment**: Node.js installed.
3. **Credentials**: The `.env.key.json` file must be in the project root.

## Setup

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Configuration**:
   Copy `.env.example` to `.env` and fill in the details:
   - `SPREADSHEET_ID`: The ID of your control spreadsheet.
   - `SPREADSHEET_RANGE`: The sheet name and range (e.g., `'2026-27'!A:O`).
   - `JANITOR_GROUP_CALENDAR_EMAIL`: The system email for the janitor group.

## Spreadsheet Structure

The spreadsheet must have the following headers (case-insensitive for `isUpdate`/`isDelete`):

| Column | Header | Description |
| :--- | :--- | :--- |
| **Control** | `isUpdate` | Set to `TRUE` to Trigger **Insert** or **Update**. |
| **Control** | `isDelete` | Set to `TRUE` to **Delete** the event from Calendar. |
| **ID** | `eventId` | *System Managed*. Stores the unique Google Event ID. |
| **ID** | `calendarId` | *System Managed*. Stores the email of the event owner (PIC). |
| **Event** | `title` | The summary/title of the event. |
| **Event** | `location` | The name of the room/resource (e.g., "Hall", "101"). |
| **Event** | `pic` | The teacher's initials (e.g., "CYN"). |
| **Event** | `startDate` | Date in `YYYY-MM-DD` format. |
| **Event** | `startTime` | Start time in `HH:mm` format. |
| **Event** | `endTime` | End time in `HH:mm` format. |
| **Event** | `recurranceRule` | Optional RRULE string (e.g., `RRULE:FREQ=WEEKLY`). |
| **Other** | `requireJanitor` | Set to `TRUE` or `Y` to invite the Janitor. |
| **Other** | `remark` | Added to the event description. |
| **Status** | `status` | *System Managed*. Shows "Success", "Deleted", or Error messages. |

## Operational Workflows

### 1. Inserting New Events
- Fill in the event details (title, location, pic, times, etc.).
- Ensure `eventId` and `calendarId` are **blank**.
- Set `isUpdate` to **TRUE**.
- Run `npm start`.

### 2. Updating Existing Events
- Change any detail in the spreadsheet (e.g., move the time from 08:00 to 09:00).
- Keep the `eventId` and `calendarId` intact.
- Set `isUpdate` to **TRUE**.
- Run `npm start`.

### 3. Deleting Events
- Set `isDelete` to **TRUE**.
- Note: `isDelete` takes precedence over `isUpdate`. If both are TRUE, the event will be deleted.
- Run `npm start`.
- The event will be removed from the calendar, and the spreadsheet row will be cleared of `eventId` and `calendarId`, and `isUpdate` / `isDelete` will be set to blank.

## Running the Tool

```bash
npm start
```

## Maintenance

- **Mappers**: The tool automatically fetches resource names and teacher emails from the school's central systems at startup.
- **Rate Limits**: The tool uses `batchUpdate` for Google Sheets to minimize API hits and stay within quotas.
- **Safety**: Always check the `status` column after a run to ensure no resources were "Declined" due to double-bookings.
