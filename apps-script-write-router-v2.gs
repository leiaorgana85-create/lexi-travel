// LEXI Travel consolidated write router.
// Use this as the complete NotesSync.gs file in the bound Apps Script project.
// It expects CalendarSync.gs (event helpers), PlanSync.gs (plan helpers),
// FlightLegs.gs (structured flight calculations), and FlightHardening.gs
// (linked-trip validation / safe row clearing) to exist in the same project.

function doPost(e) {
  try {
    const savedKey = PropertiesService
      .getScriptProperties()
      .getProperty('LEXI_API_KEY');

    const suppliedKey = String((e && e.parameter && e.parameter.key) || '');

    if (!savedKey || suppliedKey !== savedKey) {
      return json_({ ok: false, error: 'Unauthorized' });
    }

    const action = String((e && e.parameter && e.parameter.action) || '')
      .trim()
      .toLowerCase();

    if (action === 'ping' || action === 'data') return doGet(e);

    if (/^notes(?:list|get|search|ping|upsert|pin|delete)$/.test(action)) {
      return json_(travelNotebookDispatch_(action, e.parameter || {}, 'POST'));
    }

    if (/^note(?:capabilities|upsert|pin|order|delete)$/.test(action)) {
      return json_({ ok: false, error: 'Legacy note editor retired' });
    }

    if (action === 'eventcapabilities') {
      return json_({ ok: true, eventWrite: true, version: 1 });
    }

    if (action === 'eventupsert') {
      return json_(eventUpsert_(e.parameter || {}));
    }

    if (action === 'eventdelete') {
      return json_(eventDelete_(e.parameter || {}));
    }

    if (action === 'plancapabilities') {
      return json_({ ok: true, planWrite: true, version: 1 });
    }

    if (action === 'planlist') {
      return json_(planList_(e.parameter || {}));
    }

    if (action === 'planupsert') {
      return json_(planUpsert_(e.parameter || {}));
    }

    if (action === 'plandelete') {
      return json_(planDelete_(e.parameter || {}));
    }

    if (action === 'visitrecordlist') {
      return json_(visitRecordList_());
    }
    if (action === 'visitrecordupsert') {
      return json_(visitRecordUpsert_(e.parameter || {}));
    }
    if (action === 'visitrecorddelete') {
      return json_(visitRecordDelete_(e.parameter || {}));
    }

    if (action === 'visitcapabilities') {
      return json_({ ok: true, visitWrite: true, version: 1 });
    }

    return json_({ ok: false, error: 'Unknown write action' });
  } catch (error) {
    return json_({
      ok: false,
      error: error && error.message ? error.message : String(error)
    });
  }
}

function notesSheet_() {
  const sheet = SpreadsheetApp
    .getActiveSpreadsheet()
    .getSheetByName('NOTES');

  if (!sheet) {
    throw new Error('Missing sheet: NOTES');
  }

  return sheet;
}

function noteFindRow_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;

  const ids = sheet
    .getRange(2, 1, lastRow - 1, 1)
    .getDisplayValues();

  for (let i = 0; i < ids.length; i += 1) {
    if (String(ids[i][0]) === String(id)) return i + 2;
  }

  return 0;
}

function noteBool_(value) {
  return value === true || String(value || '').trim().toLowerCase() === 'true';
}

function travelWriteLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function noteWriteLock_(fn) {
  return travelWriteLock_(fn);
}

// Convert a validated YYYY-MM-DD into a Google Sheets date serial without
// involving the Apps Script project timezone. 1970-01-01 is serial 25569.
function travelSheetDateSerial_(value) {
  const text = String(value || '').trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const date = new Date(utc);

  if (date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day) {
    return null;
  }

  return utc / 86400000 + 25569;
}

// Sheets interprets a leading formula marker or apostrophe as input syntax.
// A single protective apostrophe is consumed by Sheets, not part of the stored text.
function travelLiteralText_(value) {
  const text = String(value == null ? '' : value);
  return /^[=+\-@']/.test(text) ? "'" + text : text;
}

// Format free-text cells before sending values to Sheets, even on newly allocated rows.
// Never include date/time/month/checkbox columns in this helper.
function travelSetFreeTextFormats_(sheet, row, columns) {
  const sorted = [...new Set(columns)].sort((a,b)=>a-b);
  for (let i=0; i<sorted.length;) {
    const first=sorted[i]; let last=first; i++;
    while(i<sorted.length && sorted[i]===last+1) last=sorted[i++];
    sheet.getRange(row,first,1,last-first+1).setNumberFormat('@');
  }
}
function travelSetEventTextFormats_(sheet,row) {
  travelSetFreeTextFormats_(sheet,row,[3,6,7,8]);
}
// Count columns (not cells) with at least one data-row format other than @.
// Read formats only, including the unused grid; never read note contents.
function travelFreeTextFormatCount_() {
  const book=SpreadsheetApp.getActiveSpreadsheet();
  const specs=[['EVENTS',['Title','Details','Link','Status']],['PLAN_ITEMS',['Text']],['VISIT_LIST',['Place','Purpose','Source']],['NOTES',['Title','Body']]];
  let count=0;
  for(const [name,fields] of specs) {
    const sheet=book.getSheetByName(name);
    if(!sheet) throw Error('Missing sheet: '+name);
    const headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
    for(const field of fields) {
      if(headers.filter(h=>h===field).length!==1) throw Error('Missing or duplicate free-text header: '+name+' '+field);
      const column=headers.indexOf(field)+1;
      if(sheet.getMaxRows()>1 && sheet.getRange(2,column,sheet.getMaxRows()-1,1).getNumberFormats().some(r=>r[0]!=='@')) count++;
    }
  }
  return count;
}
function travelRefreshFreeTextChecks_() {
  const checks=SpreadsheetApp.getActiveSpreadsheet().getSheetByName('CHECKS');
  if(!checks) throw Error('Missing CHECKS sheet');
  const label='Free-text columns not plain text (@)';
  const existing=checks.getRange(8,1,1,2).getValues()[0];
  if((existing[0] && existing[0]!==label)||(!existing[0] && existing[1]!=='')) throw Error('CHECKS format slot occupied');
  const count=travelFreeTextFormatCount_();
  checks.getRange(8,1,1,2).setValues([[label,count]]);
  SpreadsheetApp.flush();
  return count;
}
// Explicit read/refresh for format-only edits, which do not fire onEdit.
function travelRefreshFreeTextChecks() { return travelWriteLock_(travelRefreshFreeTextChecks_); }

// Keep CHECKS' six count formulas intact. Error history is separate and sticky.
function travelRecordError_(kind, error) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('CHECKS');
  if (!sheet) throw new Error('Missing CHECKS sheet; original error: ' + String(error && error.message || error));
  const row = kind === 'flight' ? 9 : 11;
  const label = kind === 'flight' ? 'Flight rebuild' : 'onEdit';
  const labels = [label + ' last error', label + ' last error time'];
  const existing = sheet.getRange(row, 1, 2, 1).getDisplayValues();
  if (existing.some((v,i) => v[0] && v[0] !== labels[i])) throw new Error('CHECKS error slots occupied; original error: ' + String(error && error.message || error));
  sheet.getRange(row, 1, 2, 2).setValues([[labels[0], travelLiteralText_(String(error && error.message || error))], [labels[1], new Date()]]);
  sheet.getRange(row + 1, 2).setNumberFormat('yyyy-mm-dd hh:mm:ss');
  SpreadsheetApp.flush();
}

function noteUpsert_(p) {
  return noteWriteLock_(function () {
    const id = String(p.id || '').trim();
    const title = String(p.title || '').trim() || 'Untitled Note';
    const body = String(p.body || '');
    const pinned = noteBool_(p.pinned);

    if (!id) return { ok: false, error: 'Missing note ID' };

    const sheet = notesSheet_();
    const row = noteFindRow_(sheet, id);
    const now = new Date();

    if (row) {
      const values = sheet.getRange(row, 1, 1, 8).getValues()[0];
      if (noteBool_(values[7])) return { ok: false, error: 'Note is deleted' };
      values[0] = id;
      values[1] = title;
      values[3] = body;
      values[4] = pinned;
      if (!values[5]) values[5] = 9999;
      values[6] = now;
      sheet.getRange(row, 1, 1, 8).setValues([values]);
    } else {
      if (!/^local-note-/.test(id)) {
        return { ok: false, error: 'Unknown note ID' };
      }
      sheet.appendRow([
        id,
        title,
        '',
        body,
        pinned,
        9999,
        now,
        false
      ]);
    }

    SpreadsheetApp.flush();
    return { ok: true, id: id, updatedAt: now.toISOString() };
  });
}

function notePin_(p) {
  return noteWriteLock_(function () {
    const id = String(p.id || '').trim();
    if (!id) return { ok: false, error: 'Missing note ID' };

    const sheet = notesSheet_();
    const row = noteFindRow_(sheet, id);
    if (!row) return { ok: false, error: 'Note not found' };

    const values = sheet.getRange(row, 1, 1, 8).getValues()[0];
    if (noteBool_(values[7])) return { ok: false, error: 'Note is deleted' };
    values[4] = noteBool_(p.pinned);
    values[6] = new Date();
    sheet.getRange(row, 1, 1, 8).setValues([values]);
    SpreadsheetApp.flush();

    return { ok: true, id: id, pinned: values[4] };
  });
}

function noteOrder_(p) {
  return noteWriteLock_(function () {
    let ids;
    try {
      ids = JSON.parse(String(p.ids || '[]'));
    } catch (error) {
      return { ok: false, error: 'Invalid note order payload' };
    }

    if (!Array.isArray(ids) || !ids.length) {
      return { ok: false, error: 'Missing note order' };
    }

    const orderedIds = ids.map(id => String(id || '').trim()).filter(Boolean);
    if (new Set(orderedIds).size !== orderedIds.length) {
      return { ok: false, error: 'Duplicate note ID in order' };
    }

    const sheet = notesSheet_();
    const now = new Date();

    orderedIds.forEach((id, index) => {
      const row = noteFindRow_(sheet, id);
      if (!row) throw new Error('Note not found: ' + id);
      const values = sheet.getRange(row, 1, 1, 8).getValues()[0];
      if (noteBool_(values[7])) throw new Error('Note is deleted: ' + id);
      sheet.getRange(row, 6).setValue(index + 1);
      sheet.getRange(row, 7).setValue(now);
    });

    SpreadsheetApp.flush();
    return { ok: true, count: orderedIds.length, updatedAt: now.toISOString() };
  });
}

function noteDelete_(p) {
  return noteWriteLock_(function () {
    const id = String(p.id || '').trim();
    if (!id) return { ok: false, error: 'Missing note ID' };

    const sheet = notesSheet_();
    const row = noteFindRow_(sheet, id);

    if (!row) {
      return { ok: true, id: id, alreadyMissing: true };
    }

    const values = sheet.getRange(row, 1, 1, 8).getValues()[0];
    if (noteBool_(values[7])) return { ok: true, id: id, alreadyDeleted: true };
    values[6] = new Date();
    values[7] = true;
    sheet.getRange(row, 1, 1, 8).setValues([values]);
    SpreadsheetApp.flush();

    return { ok: true, id: id, archived: true };
  });
}

function handleNotesOnEdit_(e) {
  if (!e || !e.range) return;

  const sheet = e.range.getSheet();
  if (sheet.getName() !== 'NOTES') return;

  const firstRow = Math.max(2, e.range.getRow());
  const lastRow = e.range.getRow() + e.range.getNumRows() - 1;

  for (let row = firstRow; row <= lastRow; row += 1) {
    const values = sheet.getRange(row, 2, 1, 7).getDisplayValues()[0];
    const hasContent = values.some(value => String(value || '').trim() !== '');
    if (!hasContent) continue;

    const idCell = sheet.getRange(row, 1);
    if (!String(idCell.getValue() || '').trim()) {
      idCell.setValue('sheet-note-' + Utilities.getUuid());
    }

    const sortCell = sheet.getRange(row, 6);
    if (!String(sortCell.getValue() || '').trim()) {
      sortCell.setValue(9999);
    }

    sheet.getRange(row, 7).setValue(new Date());

    const archivedCell = sheet.getRange(row, 8);
    if (String(archivedCell.getValue() || '').trim() === '') {
      archivedCell.setValue(false);
    }
  }
}

const CALENDAR_VIEW_APPOINTMENT_FORM_ = {
  sheetName: 'CALENDAR_VIEW',
  dateCell: 'R2',
  timeCell: 'Z2',
  titleCell: 'R3',
  detailsCell: 'R4',
  saveCell: 'AC4'
};

function calendarViewAppointmentOnEdit_(e) {
  if (!e || !e.range) return;

  const sheet = e.range.getSheet();
  if (sheet.getName() !== CALENDAR_VIEW_APPOINTMENT_FORM_.sheetName) return;
  if (e.range.getA1Notation() !== CALENDAR_VIEW_APPOINTMENT_FORM_.saveCell) return;
  if (String(e.value || '').toUpperCase() !== 'TRUE') return;

  const spreadsheet = sheet.getParent();
  const submitCell = sheet.getRange(CALENDAR_VIEW_APPOINTMENT_FORM_.saveCell);

  try {
    const dateValue = sheet.getRange(CALENDAR_VIEW_APPOINTMENT_FORM_.dateCell).getValue();
    const title = String(
      sheet.getRange(CALENDAR_VIEW_APPOINTMENT_FORM_.titleCell).getValue() || ''
    ).trim();
    const timeValue = sheet.getRange(CALENDAR_VIEW_APPOINTMENT_FORM_.timeCell).getValue();
    const details = String(
      sheet.getRange(CALENDAR_VIEW_APPOINTMENT_FORM_.detailsCell).getValue() || ''
    ).trim();

    const validDate = dateValue instanceof Date && !isNaN(dateValue.getTime());
    if (!validDate || !title) {
      submitCell.setValue(false);
      spreadsheet.toast(
        'Enter a Date and Title.',
        'Add Appointment',
        5
      );
      return;
    }

    const events = spreadsheet.getSheetByName('EVENTS');
    if (!events) throw new Error('Missing sheet: EVENTS');

    const targetRow = events.getLastRow() + 1;
    if (targetRow > events.getMaxRows()) {
      events.insertRowAfter(events.getMaxRows());
    }

    travelSetEventTextFormats_(events,targetRow);
    events.getRange(targetRow, 1, 1, 10).setValues([[
      'sheet-event-' + Utilities.getUuid(),
      dateValue,
      travelLiteralText_(title),
      typeof timeValue === 'string' ? travelLiteralText_(timeValue) : timeValue,
      'Appointment',
      travelLiteralText_(details),
      '',
      '',
      '',
      ''
    ]]);
    events.getRange(targetRow, 2).setNumberFormat('yyyy-mm-dd');

    sortEventsByDate_();

    sheet.getRangeList([
      CALENDAR_VIEW_APPOINTMENT_FORM_.dateCell,
      CALENDAR_VIEW_APPOINTMENT_FORM_.timeCell,
      CALENDAR_VIEW_APPOINTMENT_FORM_.titleCell,
      CALENDAR_VIEW_APPOINTMENT_FORM_.detailsCell
    ]).clearContent();
    submitCell.setValue(false);
    SpreadsheetApp.flush();
    spreadsheet.toast('Appointment added.', 'Add Appointment', 3);
  } catch (error) {
    submitCell.setValue(false);
    spreadsheet.toast(
      'Appointment was not added: ' + (error && error.message ? error.message : String(error)),
      'Add Appointment',
      6
    );
    throw error;
  }
}

function onEdit(e) {
  if (!e || !e.range) return;

  try {
    return travelWriteLock_(function () {

      // FLIGHT_LEGS validation/cleanup runs before recalculation.
      flightHardeningOnEdit_(e);
      flightLegsOnEdit_(e);

      const sheetName = e.range.getSheet().getName();

      // Flight edits can create or move generated EVENTS rows, so sort only after
      // FlightHardening + FlightLegs have finished rebuilding the projection.
      if (sheetName === 'FLIGHT_LEGS' || sheetName === 'AIRPORT_TZ') {
        sortEventsByDate_();
        return;
      }

      if (sheetName === 'EVENTS') {
        eventSheetOnEdit_(e);
        travelRefreshFreeTextChecks_();
        return;
      }

      if (sheetName === 'CALENDAR_VIEW') {
        calendarViewAppointmentOnEdit_(e);
        return;
      }

      if (sheetName === 'PLAN_ITEMS') {
        planSheetOnEdit_(e);
        travelRefreshFreeTextChecks_();
        return;
      }

      if (sheetName === 'VISIT_LIST' || sheetName === 'NOTES') travelRefreshFreeTextChecks_();
      // Notebook rows use their own schema; do not run the legacy note hook.
    });
  } catch (error) {
    travelRecordError_('edit', error);
    throw error;
  }
}
