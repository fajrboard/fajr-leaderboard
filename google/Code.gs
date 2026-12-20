/**
 * Fajr Leaderboard — registration script (Google Sheet + Google Form).
 *
 * What it does:
 *  - "Set up" builds the registration form, links it to this sheet and turns on the automatic trigger.
 *  - On every form answer: checks age, gives the next ID (FL-0001, FL-0002, ...), adds the kid to the "Kids" tab
 *    and emails the parent the ID and QR code. Same kid registered again -> the existing card is resent.
 *    18 or older -> no ID; the parent gets a short "not eligible" email.
 *  - Serves a read-only list of kids to the leaderboard PC (needs the secret sync key).
 *
 * Setup steps are in docs/registration.md. No need to edit this file: the masjid's name and the
 * other wording are set from the sheet menu (Fajr Leaderboard → Settings) and are kept when you
 * paste a newer version of this script.
 */

// Fixed rules. Keep ID_PREFIX and ID_DIGITS as they are: the leaderboard PC expects IDs like FL-0042.
var RULES = {
  ID_PREFIX: 'FL-',
  ID_DIGITS: 4,
  MAX_AGE: 17                       // 18 and older can't register
};

// Wording set from the menu (Fajr Leaderboard → Settings), stored in the script's properties.
var SETTINGS = [
  { key: 'MOSQUE_NAME', label: 'Masjid name', help: 'Shown on the form and in the emails, e.g. "Al-Noor Masjid".', fallback: 'Our Masjid' },
  { key: 'PROGRAM_NAME', label: 'Program name', help: 'What the program is called, e.g. "Fajr Leaderboard" or "The Stars of Fajr".', fallback: 'Fajr Leaderboard' },
  { key: 'SENDER_NAME', label: 'Email sender name', help: 'The "from" name parents see. Usually the masjid name.', fallback: '' },
  { key: 'REPLY_TO', label: 'Reply-to address', help: 'Where parents\' replies go (any email address). Type - to clear it; empty means replies come to this Google account.', fallback: '' }
];

var cfgCache_ = null;
/** Current settings, with fallbacks. Also carries RULES. */
function cfg_() {
  if (cfgCache_) return cfgCache_;
  var props = PropertiesService.getScriptProperties();
  var c = {};
  SETTINGS.forEach(function (s) { c[s.key] = props.getProperty(s.key) || s.fallback; });
  if (!c.SENDER_NAME) c.SENDER_NAME = c.MOSQUE_NAME;
  Object.keys(RULES).forEach(function (k) { c[k] = RULES[k]; });
  cfgCache_ = c;
  return c;
}

var KIDS_SHEET = 'Kids';
var LOG_SHEET = 'Log';
var KIDS_HEADERS = ['ID', 'First name', 'Last name', 'Date of birth', 'Gender', 'Parent name', 'Parent email', 'Registered', 'Last email sent'];
var LOG_HEADERS = ['Time', 'Child', 'Parent email', 'Result'];

// Form question titles (the script reads answers by these titles — keep them in step with the form).
var Q = {
  first: "Child's first name",
  last: "Child's last name",
  dob: "Child's date of birth",
  gender: "Child's gender",
  parent: 'Parent / guardian name',
  email: 'Parent / guardian email',
  consent: 'Consent'
};
function consentText_() {
  return "I am the child's parent or guardian. I agree that " + cfg_().MOSQUE_NAME +
    " may keep my child's name and date of birth for " + cfg_().PROGRAM_NAME +
    ", and show my child's first name and last initial on the leaderboard screen in the masjid.";
}

// ---------------------------------------------------------------- menu & setup

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Fajr Leaderboard')
    .addItem('1. Set up form & automation', 'setup')
    .addItem('Settings (masjid name, emails)', 'settings')
    .addSeparator()
    .addItem('Resend card for the selected kid', 'resendSelected')
    .addItem('Show sync link & key', 'showSyncInfo')
    .addItem('Make a new sync key', 'newSyncKey')
    .addToUi();
}

/** Asks for each setting. Blank keeps the current value. Returns false if cancelled. */
function settings() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  for (var i = 0; i < SETTINGS.length; i++) {
    var s = SETTINGS[i];
    var now = props.getProperty(s.key) || '';
    var r = ui.prompt('Settings ' + (i + 1) + ' of ' + SETTINGS.length + ': ' + s.label,
      s.help + '\n\nNow: ' + (now || '(not set)') + '\nType a new value, or leave blank to keep it.', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return false;
    var v = r.getResponseText().trim();
    if (v === '-') props.deleteProperty(s.key);
    else if (v) props.setProperty(s.key, v);
  }
  cfgCache_ = null;
  var c = cfg_();
  ui.alert('Settings saved', 'Masjid: ' + c.MOSQUE_NAME + '\nProgram: ' + c.PROGRAM_NAME + '\nSender name: ' + c.SENDER_NAME +
    '\nReplies go to: ' + (c.REPLY_TO || 'this Google account') +
    '\n\nNew emails use these right away. A form made earlier keeps its old title and consent wording: edit the form to change them.',
    ui.ButtonSet.OK);
  return true;
}

function setup() {
  var ss = SpreadsheetApp.getActive();
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('MOSQUE_NAME') && !settings()) return;
  ensureSheet_(ss, KIDS_SHEET, KIDS_HEADERS);
  ensureSheet_(ss, LOG_SHEET, LOG_HEADERS);
  ss.getSheetByName(KIDS_SHEET).getRange('D:D').setNumberFormat('yyyy-mm-dd');

  var form = null;
  var formId = props.getProperty('FORM_ID');
  if (formId) { try { form = FormApp.openById(formId); } catch (err) { form = null; } }
  if (!form) {
    form = buildForm_();
    form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
    props.setProperty('FORM_ID', form.getId());
  }

  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'onFormSubmit') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('onFormSubmit').forSpreadsheet(ss).onFormSubmit().create();

  if (!props.getProperty('SYNC_KEY')) props.setProperty('SYNC_KEY', makeKey_());

  SpreadsheetApp.getUi().alert('Fajr Leaderboard is set up',
    'Form link for parents:\n' + form.getPublishedUrl() +
    '\n\nAnswers arrive in this sheet. New kids appear in the "Kids" tab and every action is listed in "Log".' +
    '\n\nNext: deploy the sync link (see docs/registration.md, step 5).', SpreadsheetApp.getUi().ButtonSet.OK);
}

function buildForm_() {
  var form = FormApp.create(cfg_().PROGRAM_NAME + ' — Registration');
  form.setTitle(cfg_().PROGRAM_NAME + ' — ' + cfg_().MOSQUE_NAME)
    .setDescription('Register your child for ' + cfg_().PROGRAM_NAME + '. After you submit, you will get an email ' +
      "with your child's ID and QR code. Your child scans it at the masjid each time they come to pray.\n\n" +
      'For children under 18. One form per child.')
    .setConfirmationMessage("Thank you! Check your email for your child's QR code. " +
      "If it hasn't arrived in a few minutes, please check your spam folder.")
    .setAllowResponseEdits(false)
    .setCollectEmail(false);
  form.addTextItem().setTitle(Q.first).setRequired(true);
  form.addTextItem().setTitle(Q.last).setRequired(true);
  form.addDateItem().setTitle(Q.dob).setIncludesYear(true).setRequired(true);
  var g = form.addMultipleChoiceItem().setTitle(Q.gender).setRequired(true);
  g.setChoices([g.createChoice('Boy'), g.createChoice('Girl')]);
  form.addTextItem().setTitle(Q.parent).setRequired(true);
  form.addTextItem().setTitle(Q.email).setRequired(true)
    .setValidation(FormApp.createTextValidation().requireTextIsEmail().build());
  var c = form.addCheckboxItem().setTitle(Q.consent).setRequired(true);
  c.setChoices([c.createChoice(consentText_())]);
  return form;
}

function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sh;
}

// ---------------------------------------------------------------- form answers

function onFormSubmit(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sheet = e.range.getSheet();
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    var values = e.range.getValues()[0];
    var answer = {};
    headers.forEach(function (h, i) { answer[String(h).trim()] = values[i]; });
    handleRegistration_(answer, new Date());
  } finally {
    lock.releaseLock();
  }
}

/** Core rules for one form answer. Returns what happened (also written to the Log tab). */
function handleRegistration_(answer, now) {
  var tz = tz_();
  var reg = {
    first: cleanName_(answer[Q.first]),
    last: cleanName_(answer[Q.last]),
    dob: toYmd_(answer[Q.dob], tz),
    gender: String(answer[Q.gender] || '').trim(),
    parent: cleanName_(answer[Q.parent]),
    email: String(answer[Q.email] || '').trim().toLowerCase()
  };
  var who = (reg.first + ' ' + reg.last).trim();
  var today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');

  var problem = !reg.first || !reg.last ? 'name missing'
    : !reg.dob ? 'date of birth not readable'
    : reg.dob > today ? 'date of birth is in the future'
    : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(reg.email) ? 'email not valid'
    : '';
  if (problem) return log_(now, who, reg.email, 'Needs review: ' + problem + ' (no ID, no email)');

  if (ageOn_(reg.dob, today) > cfg_().MAX_AGE) {
    var r = trySend_(function () { sendNotEligible_(reg); });
    return log_(now, who, reg.email, 'Not eligible (18+): no ID' + (r ? '; email FAILED: ' + r : '; parent emailed'));
  }

  var kids = ss_().getSheetByName(KIDS_SHEET);
  var rows = kids.getLastRow() > 1 ? kids.getRange(2, 1, kids.getLastRow() - 1, KIDS_HEADERS.length).getValues() : [];
  var key = matchKey_(reg.first, reg.last, reg.dob);
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (!isId_(row[0]) || matchKey_(row[1], row[2], toYmd_(row[3], tz)) !== key) continue;
    var onFile = String(row[6] || '').trim().toLowerCase();
    var err = trySend_(function () { sendCard_(rowToKid_(row, tz)); });
    if (!err) kids.getRange(i + 2, 9).setValue(now);
    var note = onFile !== reg.email ? ' (form had a different email: ' + reg.email + ' — update the Kids tab if it changed, then resend)' : '';
    return log_(now, who, onFile, 'Already registered as ' + row[0] + (err ? '; resend FAILED: ' + err : '; card resent to email on file') + note);
  }

  var id = nextId_(rows);
  kids.appendRow([id, reg.first, reg.last, reg.dob, reg.gender, reg.parent, reg.email, now, '']);
  var kidRow = kids.getLastRow();
  var sendErr = trySend_(function () { sendCard_({ id: id, first: reg.first, last: reg.last, parent: reg.parent, email: reg.email }); });
  if (!sendErr) kids.getRange(kidRow, 9).setValue(now);
  return log_(now, who, reg.email, 'Registered as ' + id + (sendErr ? '; email FAILED: ' + sendErr + ' — use "Resend card"' : '; card emailed'));
}

function resendSelected() {
  var ui = SpreadsheetApp.getUi();
  var sh = SpreadsheetApp.getActiveSheet();
  var r = sh.getActiveRange() ? sh.getActiveRange().getRow() : 0;
  if (sh.getName() !== KIDS_SHEET || r < 2) { ui.alert('Open the "Kids" tab and click a kid\'s row first.'); return; }
  var row = sh.getRange(r, 1, 1, KIDS_HEADERS.length).getValues()[0];
  if (!isId_(row[0])) { ui.alert('That row has no valid ID.'); return; }
  var kid = rowToKid_(row, tz_());
  var err = trySend_(function () { sendCard_(kid); });
  if (!err) sh.getRange(r, 9).setValue(new Date());
  log_(new Date(), kid.first + ' ' + kid.last, kid.email, err ? 'Resend FAILED: ' + err : 'Card resent (' + kid.id + ')');
  ui.alert(err ? 'Could not send: ' + err : 'Card for ' + kid.id + ' sent to ' + kid.email);
}

// ---------------------------------------------------------------- emails

function sendCard_(kid) {
  var shortName = kid.first + ' ' + kid.last.charAt(0).toUpperCase() + '.';
  var png = Utilities.newBlob(toSignedBytes_(qrPngBytes_(kid.id, 10)), 'image/png', 'FajrLeaderboard-' + kid.id + '.png');
  var html =
    '<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;color:#1b2033">' +
    '<h2 style="margin:0">' + esc_(cfg_().MOSQUE_NAME) + '</h2>' +
    '<div style="color:#c2410c;font-weight:bold;margin:2px 0 16px">' + esc_(cfg_().PROGRAM_NAME) + ' &#11088;</div>' +
    '<p>Assalamu alaikum ' + esc_(kid.parent || '') + ',</p>' +
    '<p>' + esc_(kid.first) + ' is registered for <b>' + esc_(cfg_().PROGRAM_NAME) + '</b>. Here is ' + esc_(kid.first) + "'s QR code:</p>" +
    '<div style="text-align:center;border:3px solid #ffc83d;border-radius:16px;padding:16px;margin:16px 0">' +
    '<img src="cid:qr" width="220" height="220" alt="QR code ' + esc_(kid.id) + '" style="display:block;margin:0 auto">' +
    '<div style="font-size:20px;font-weight:bold;margin-top:8px">' + esc_(shortName) + '</div>' +
    '<div style="font-size:16px;letter-spacing:2px;color:#5b6478">' + esc_(kid.id) + '</div></div>' +
    '<p><b>How it works:</b> each time ' + esc_(kid.first) + ' comes to the masjid for prayer, hold this QR code up to the scanner ' +
    'next to the leaderboard screen — on a phone or printed on paper. Points appear on the screen straight away.</p>' +
    '<p>Keep this email. The QR code is also attached as a picture, so you can save it to your phone or print it.</p>' +
    '<p>Questions? Just reply to this email.</p>' +
    '<p>JazakAllahu khairan,<br>' + esc_(cfg_().MOSQUE_NAME) + '</p></div>';
  var text = kid.first + ' is registered for ' + cfg_().PROGRAM_NAME + '. ID: ' + kid.id +
    '. The QR code is attached — show it at the scanner in the masjid each time ' + kid.first + ' comes to pray.';
  MailApp.sendEmail(mailOptions_({
    to: kid.email,
    subject: cfg_().PROGRAM_NAME + ': ' + kid.first + "'s QR code (" + kid.id + ')',
    body: text,
    htmlBody: html,
    inlineImages: { qr: png },
    attachments: [png]
  }));
}

function sendNotEligible_(reg) {
  var html =
    '<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;color:#1b2033">' +
    '<p>Assalamu alaikum ' + esc_(reg.parent) + ',</p>' +
    '<p>Thank you for registering ' + esc_(reg.first) + ' for <b>' + esc_(cfg_().PROGRAM_NAME) + '</b>. ' +
    'The program is for children under 18, so we could not register ' + esc_(reg.first) + '.</p>' +
    '<p>If the date of birth was entered by mistake, please fill in the form again with the correct date.</p>' +
    '<p>JazakAllahu khairan,<br>' + esc_(cfg_().MOSQUE_NAME) + '</p></div>';
  MailApp.sendEmail(mailOptions_({
    to: reg.email,
    subject: cfg_().PROGRAM_NAME + ': registration for ' + reg.first,
    body: 'The program is for children under 18, so we could not register ' + reg.first +
      '. If the date of birth was wrong, please fill in the form again.',
    htmlBody: html
  }));
}

function mailOptions_(o) {
  o.name = cfg_().SENDER_NAME;
  if (cfg_().REPLY_TO) o.replyTo = cfg_().REPLY_TO;
  return o;
}

function trySend_(fn) {
  try { fn(); return ''; } catch (err) { return String(err && err.message || err); }
}

// ---------------------------------------------------------------- sync link for the leaderboard PC

/** GET <web app link>?key=<sync key>  ->  JSON list of kids. Read-only. */
function doGet(e) {
  var given = String((e && e.parameter && e.parameter.key) || '');
  var secret = PropertiesService.getScriptProperties().getProperty('SYNC_KEY') || '';
  if (!secret || !sameText_(given, secret)) return json_({ ok: false, error: 'bad_key' });
  var list = listKids_();
  return json_({ ok: true, generated_at: new Date().toISOString(), kids: list.kids, problems: list.problems });
}

function listKids_() {
  var tz = tz_();
  var sh = ss_().getSheetByName(KIDS_SHEET);
  var out = { kids: [], problems: [] };
  if (!sh || sh.getLastRow() < 2) return out;
  var rows = sh.getRange(2, 1, sh.getLastRow() - 1, KIDS_HEADERS.length).getValues();
  var seen = {};
  rows.forEach(function (row, i) {
    if (row.every(function (v) { return v === '' || v === null; })) return;
    var rowNo = i + 2;
    var id = String(row[0] || '').trim().toUpperCase();
    var issue = !isId_(id) ? 'missing or invalid ID'
      : seen[id] ? 'same ID used twice (row ' + seen[id] + ')'
      : !cleanName_(row[1]) || !cleanName_(row[2]) ? 'name missing'
      : !toYmd_(row[3], tz) ? 'date of birth not readable'
      : '';
    if (issue) { out.problems.push({ row: rowNo, id: id, issue: issue }); return; }
    seen[id] = rowNo;
    out.kids.push(rowToKid_(row, tz, true));
  });
  return out;
}

function showSyncInfo() {
  var key = PropertiesService.getScriptProperties().getProperty('SYNC_KEY');
  SpreadsheetApp.getUi().alert('Sync link & key',
    'Sync link:\nIn Apps Script, open Deploy → Manage deployments and copy the Web app URL (it ends in /exec). ' +
    'If there is no deployment yet, see docs/registration.md, step 5.' +
    '\n\nSync key:\n' + (key || '(run "Set up" first)') +
    '\n\nEnter both on the leaderboard admin page. Keep the key private.', SpreadsheetApp.getUi().ButtonSet.OK);
}

function newSyncKey() {
  var ui = SpreadsheetApp.getUi();
  var ok = ui.alert('Make a new sync key?', 'The leaderboard PC will stop syncing until you enter the new key on its admin page.', ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;
  PropertiesService.getScriptProperties().setProperty('SYNC_KEY', makeKey_());
  showSyncInfo();
}

// ---------------------------------------------------------------- helpers

function ss_() { return SpreadsheetApp.getActive(); }
function tz_() { return ss_().getSpreadsheetTimeZone() || Session.getScriptTimeZone(); }

function rowToKid_(row, tz, forSync) {
  var kid = {
    id: String(row[0]).trim().toUpperCase(),
    first: cleanName_(row[1]), last: cleanName_(row[2]), dob: toYmd_(row[3], tz),
    gender: String(row[4] || '').trim(), parent: cleanName_(row[5]), email: String(row[6] || '').trim().toLowerCase()
  };
  if (!forSync) return kid;
  return { id: kid.id, first_name: kid.first, last_name: kid.last, dob: kid.dob, gender: kid.gender,
    parent_name: kid.parent, parent_email: kid.email };
}

function cleanName_(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }

function matchKey_(first, last, dobYmd) {
  return [first, last].map(function (s) { return cleanName_(s).toLowerCase(); }).join('|') + '|' + dobYmd;
}

function isId_(v) {
  return new RegExp('^' + cfg_().ID_PREFIX.replace(/[-]/g, '\\-') + '\\d{' + cfg_().ID_DIGITS + ',}$', 'i').test(String(v || '').trim());
}

/** Next ID: never reuses a number, even if a row was deleted. */
function nextId_(rows) {
  var props = PropertiesService.getScriptProperties();
  var maxSeen = 0;
  rows.forEach(function (r) {
    if (isId_(r[0])) maxSeen = Math.max(maxSeen, parseInt(String(r[0]).replace(/\D/g, ''), 10));
  });
  var n = Math.max(parseInt(props.getProperty('NEXT_ID') || '1', 10), maxSeen + 1);
  props.setProperty('NEXT_ID', String(n + 1));
  var num = String(n);
  while (num.length < cfg_().ID_DIGITS) num = '0' + num;
  return cfg_().ID_PREFIX + num;
}

/** Date cell or text -> 'YYYY-MM-DD' (or '' if unreadable). */
function toYmd_(v, tz) {
  if (v instanceof Date || (v && typeof v.getTime === 'function')) {
    return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  }
  var m = String(v || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return '';
  var y = +m[1], mo = +m[2], d = +m[3];
  var check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return '';
  return m[1] + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
}

function ageOn_(dobYmd, todayYmd) {
  var b = dobYmd.split('-').map(Number), t = todayYmd.split('-').map(Number);
  var age = t[0] - b[0];
  if (t[1] < b[1] || (t[1] === b[1] && t[2] < b[2])) age--;
  return age;
}

function log_(now, who, email, result) {
  var sh = ss_().getSheetByName(LOG_SHEET);
  if (sh) sh.appendRow([now, who, email, result]);
  return result;
}

function makeKey_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }

function sameText_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function esc_(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function toSignedBytes_(bytes) { return bytes.map(function (b) { return b > 127 ? b - 256 : b; }); }
