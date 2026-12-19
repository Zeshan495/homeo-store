#!/usr/bin/env node
/* HomeoStore — seed data checks (no dependencies).
 *   node scripts/validate-data.js
 * Loads www/data/medicines.js, conditions.js and conventional.js in a sandbox and checks that they are
 * consistent and safe to ship. Exits with code 1 and a list of problems if anything is wrong.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const problems = [];
const fail = msg => problems.push(msg);

/* ---- load ---- */
const sandbox = { window: {} };
vm.createContext(sandbox);
for (const f of ['medicines.js', 'conditions.js', 'conventional.js']) {
  const file = path.join(ROOT, 'www/data', f);
  try { vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file }); }
  catch (e) { console.error('✖ ' + f + ' is not valid JavaScript: ' + e.message); process.exit(1); }
}
const MEDS = sandbox.window.SEED_MEDICINES;
const CONDS = sandbox.window.SEED_CONDITIONS;
const CONV = sandbox.window.SEED_CONVENTIONAL;
if (!Array.isArray(MEDS)) fail('medicines.js: window.SEED_MEDICINES is not an array');
if (!Array.isArray(CONDS)) fail('conditions.js: window.SEED_CONDITIONS is not an array');
if (!CONV || typeof CONV.meds !== 'object' || typeof CONV.conditions !== 'object') fail('conventional.js: window.SEED_CONVENTIONAL must have "meds" and "conditions" objects');
if (problems.length) report();

/* ---- helpers ---- */
const nonEmpty = s => typeof s === 'string' && s.trim().length > 0;
const ARABIC_LETTER = /[\u0600-\u06FF]/;
const WRONG_ARABIC = /[\u064A\u0643\u0629]/;   // Arabic ي ك ة — Urdu uses ی ک ہ/ۃ
function checkUr(where, s) {
  if (!nonEmpty(s)) return fail(where + ': empty Urdu text');
  if (!ARABIC_LETTER.test(s)) fail(where + ': Urdu text has no Urdu letters: "' + s.slice(0, 40) + '"');
  const m = s.match(WRONG_ARABIC);
  if (m) fail(where + ': uses Arabic letter "' + m[0] + '" (U+' + m[0].charCodeAt(0).toString(16).toUpperCase() + ') — use the Urdu form (ی ک ہ)');
}
function checkPairArrays(where, en, ur, { allowEmpty } = {}) {
  if (!Array.isArray(en) || !Array.isArray(ur)) return fail(where + ': EN/UR lists missing');
  if (en.length !== ur.length) fail(where + ': EN has ' + en.length + ' items but UR has ' + ur.length);
  if (!allowEmpty && !en.length) fail(where + ': list is empty');
  en.forEach((s, i) => { if (!nonEmpty(s)) fail(where + '[' + i + ']: empty English text'); });
  ur.forEach((s, i) => checkUr(where + '[' + i + ']', s));
}

/* Dose / schedule patterns that must never appear in conventional-medicine text. Temperatures (39°C), percentages
 * in product names (1%, 2%), the Umang helpline and the 1122 rescue number are allowed. */
const DOSE_PATTERNS = [
  /\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|ug|ml|mL|g|gm|gms|grams?|kg|iu|units?)\b/i,
  /\d+(?:[.,]\d+)?\s*(?:tablets?|tabs?|caps(?:ules)?|pills?|sachets?|lozenges?|drops?|puffs?|sprays?|tsp|tbsp|teaspoons?|tablespoons?|spoons?(?:ful)?|doses?)\b/i,
  /\d+\s*(?:x|times?)\s*(?:a|per|daily|each)\b/i,
  /\b(?:once|twice|thrice)\s+(?:a|per|daily|each)\b/i,
  /\b(?:every|each)\s+\d+\s*(?:-\s*\d+\s*)?(?:hours?|hrs?|h)\b/i,
  /\b\d+\s*(?:-|to|–)\s*\d+\s*(?:hourly|times)\b/i,
  /\b(?:od|bd|bid|tds|tid|qid|qds|prn)\b/,
  /(?:ملی\s*گرام|ملی\s*لیٹر|(?:\d+|ایک|دو|تین|آدھا|آدھی)\s*(?:چمچ|چمچے|چمچہ|گولی|گولیاں|قطرے)|دن میں\s*(?:\d+|ایک|دو|تین|چار)\s*بار|\d+\s*بار)/,
];
const ALLOWED = [/0311-7786264/g, /\b1122\b/g, /\d+(?:\.\d+)?\s*°C/g, /\d+%/g];
function checkNoDose(where, s) {
  if (typeof s !== 'string') return;
  let t = s;
  ALLOWED.forEach(re => { t = t.replace(re, ' '); });
  for (const re of DOSE_PATTERNS) {
    const m = t.match(re);
    if (m) { fail(where + ': looks like a dose or schedule ("' + m[0] + '") — conventional text must not give doses'); break; }
  }
}

/* ---- homeopathy ---- */
const medIds = new Set();
(MEDS || []).forEach((m, i) => {
  if (!nonEmpty(m.id)) fail('medicines[' + i + ']: missing id');
  else if (medIds.has(m.id)) fail('medicines: duplicate id "' + m.id + '"');
  medIds.add(m.id);
});
const condIds = new Set();
(CONDS || []).forEach((c, i) => {
  if (!nonEmpty(c.id)) return fail('conditions[' + i + ']: missing id');
  if (condIds.has(c.id)) fail('conditions: duplicate id "' + c.id + '"');
  condIds.add(c.id);
  if (!nonEmpty(c.en)) fail('conditions.' + c.id + ': missing English name');
  checkUr('conditions.' + c.id + '.ur', c.ur);
  if (!nonEmpty(c.group)) fail('conditions.' + c.id + ': missing group');
  (c.remedies || []).forEach(r => { if (!medIds.has(r)) fail('conditions.' + c.id + ': unknown remedy id "' + r + '"'); });
});

/* ---- conventional: medicines ---- */
const CHILD = ['ok', 'label-age', 'no'];
const PREG = ['ok', 'ask-doctor', 'avoid'];
const convMeds = CONV.meds;
Object.keys(convMeds).forEach(id => {
  const m = convMeds[id], w = 'conventional.meds.' + id;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) fail(w + ': id must be kebab-case');
  if (!nonEmpty(m.name)) fail(w + ': missing name');
  checkUr(w + '.nameUr', m.nameUr);
  if (!nonEmpty(m.form)) fail(w + ': missing form');
  if (m.formUr != null) checkUr(w + '.formUr', m.formUr);
  if (!Array.isArray(m.brands)) fail(w + ': brands must be an array');
  else m.brands.forEach((b, i) => { if (!nonEmpty(b)) fail(w + '.brands[' + i + ']: empty'); });
  if (m.match != null && (!Array.isArray(m.match) || m.match.some(x => !nonEmpty(x) || x !== x.toLowerCase()))) fail(w + ': match must be a list of lowercase product-name words');
  checkPairArrays(w + '.cautions', m.cautionsEn, m.cautionsUr);
  if (!CHILD.includes(m.child)) fail(w + ': child must be one of ' + CHILD.join(', '));
  if (!PREG.includes(m.pregnancy)) fail(w + ': pregnancy must be one of ' + PREG.join(', '));
  [m.name, m.nameUr, m.form, m.formUr].concat(m.brands || [], m.cautionsEn || [], m.cautionsUr || []).forEach(s => checkNoDose(w, s));
});

/* ---- conventional: conditions ---- */
const convConds = CONV.conditions;
const byId = {};
(CONDS || []).forEach(c => { byId[c.id] = c; });
condIds.forEach(id => { if (!convConds[id]) fail('conventional.conditions: missing entry for condition "' + id + '"'); });
Object.keys(convConds).forEach(id => {
  const c = convConds[id], w = 'conventional.conditions.' + id;
  if (!condIds.has(id)) return fail(w + ': not a condition in SEED_CONDITIONS');
  if (!Array.isArray(c.meds)) return fail(w + ': meds must be an array');
  const seen = new Set();
  c.meds.forEach((x, i) => {
    const wi = w + '.meds[' + i + ']';
    if (!convMeds[x.id]) fail(wi + ': unknown medicine id "' + x.id + '"');
    if (seen.has(x.id)) fail(wi + ': "' + x.id + '" listed twice');
    seen.add(x.id);
    if (!nonEmpty(x.forEn)) fail(wi + ': missing forEn');
    checkUr(wi + '.forUr', x.forUr);
    checkNoDose(wi, x.forEn); checkNoDose(wi, x.forUr);
  });
  checkPairArrays(w + '.selfCare', c.selfCareEn || [], c.selfCareUr || [], { allowEmpty: true });
  if (!nonEmpty(c.doctorEn)) fail(w + ': doctorEn ("when to see a doctor") is required');
  checkUr(w + '.doctorUr', c.doctorUr);
  [c.doctorEn, c.doctorUr].concat(c.selfCareEn || [], c.selfCareUr || []).forEach(s => checkNoDose(w, s));

  const group = byId[id] && byId[id].group;
  if (group === 'Pregnancy & Childbirth') {
    c.meds.forEach(x => { const m = convMeds[x.id]; if (m && m.pregnancy === 'avoid') fail(w + ': pregnancy condition lists "' + x.id + '", which is marked avoid in pregnancy'); });
  }
  if (group === "Men's Health" && c.meds.length) fail(w + ": Men's Health conditions must not list any over-the-counter medicine");
});

report();

function report() {
  if (problems.length) {
    console.error('✖ Medicine data check failed (' + problems.length + ' problem' + (problems.length === 1 ? '' : 's') + '):');
    problems.forEach(p => console.error('  - ' + p));
    process.exit(1);
  }
  const conv = Object.values(CONV.conditions);
  const withMeds = conv.filter(c => c.meds.length).length;
  console.log('✔ Data OK: ' + MEDS.length + ' remedies, ' + CONDS.length + ' conditions, ' + Object.keys(CONV.meds).length +
    ' pharmacy medicines (' + withMeds + ' conditions with medicines, ' + (conv.length - withMeds) + ' doctor-advice only).');
}
