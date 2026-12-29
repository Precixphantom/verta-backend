// src/config/previewMaryLoad.js
// DRY RUN for loading Mary's 60 course file.
// It only READS from the database (SELECT queries) and writes one report file
// on your laptop. It changes NOTHING in the database.
// Run it from the verta-backend folder:  node src/config/previewMaryLoad.js

import fs from 'node:fs'; // Node's built in tool for reading and writing files
import xlsx from 'xlsx'; // reads Excel files (already installed in your project)
import pool from './db.js'; // the shared connection to Neon

const FILE_PATH = './data/Verta_course_data_60_courses.xlsx'; // where Mary's file must be saved
const SHEET_NAME = 'in'; // only the sheet of confirmed offerings is used
const REPORT_PATH = './data/preview_course_differences.csv'; // the report this script writes

// Turns any value into clean text: empty cells become '' and extra spaces are trimmed
const clean = (value) => (value === null || value === undefined ? '' : String(value).trim());

// Wraps a value for a CSV file: doubles any quotes, then puts quotes around it
const csvCell = (value) => `"${clean(value).replace(/"/g, '""')}"`;

// Stops the script with a clear message
const stopWith = (message) => {
  console.error('STOPPED:', message);
  process.exit(1); // 1 means something is wrong
};

const preview = async () => {
  try {
    // ---------- 1. READ MARY'S FILE ----------
    if (!fs.existsSync(FILE_PATH)) {
      stopWith(`Mary's file was not found at ${FILE_PATH}. Create a "data" folder and put the file in it.`);
    }
    const workbook = xlsx.readFile(FILE_PATH); // open the Excel file
    const sheet = workbook.Sheets[SHEET_NAME]; // pick the "in" sheet
    if (!sheet) stopWith(`The sheet "${SHEET_NAME}" was not found in Mary's file.`);

    // One object per row; empty cells become null
    const rawRows = xlsx.utils.sheet_to_json(sheet, { defval: null });

    // Rename Mary's columns to short names and clean every value
    const mary = rawRows.map((r) => ({
      course: clean(r.course_name),
      localName: clean(r.localized_course_name),
      university: clean(r.university_name),
      description: clean(r.course_description),
      jamb: clean(r.jamb_subjects),
      olevel: clean(r.olevel_requirements),
      salary: clean(r.ngn_salary_range_yearly),
      usd: clean(r.usd_salary_range_yearly),
      industries: clean(r.industry_verticals),
    }));

    // Every row must at least have these four things, or the load would be unsafe
    const incomplete = mary.filter((r) => !r.course || !r.university || !r.localName || !r.jamb);
    if (incomplete.length > 0) stopWith(`${incomplete.length} rows in Mary's file are missing a course, university, local name or JAMB subjects.`);

    // Mary repeats the course details on every university row, so keep one copy per course
    const maryCourses = new Map(); // course name -> its details
    let inconsistent = 0; // counts courses whose rows disagree with each other
    for (const r of mary) {
      const first = maryCourses.get(r.course);
      if (!first) {
        maryCourses.set(r.course, r); // first time we see this course
      } else if (first.description !== r.description || first.jamb !== r.jamb || first.olevel !== r.olevel
        || first.salary !== r.salary || first.usd !== r.usd || first.industries !== r.industries) {
        inconsistent++; // same course, different details on another row
      }
    }

    console.log('--- MARY\'S FILE ---');
    console.log('Rows read:', mary.length, '| Distinct courses:', maryCourses.size);
    console.log('Courses whose rows disagree with each other (should be 0):', inconsistent);

    // ---------- 2. READ THE DATABASE (SELECT only, nothing is changed) ----------
    const dbCourses = (await pool.query(
      `SELECT id, name, description, jamb_combination, salary_range, usd_salary_range,
              olevel_requirements, industry_verticals
       FROM courses ORDER BY id`
    )).rows;
    const dbUniversities = (await pool.query(`SELECT id, name FROM universities`)).rows;
    const dbPairs = (await pool.query(
      `SELECT cv.id, c.name AS course, u.name AS university,
              cv.localized_course_name, cv.cutoff_status
       FROM course_university cv
       JOIN courses c ON c.id = cv.course_id
       JOIN universities u ON u.id = cv.university_id`
    )).rows;

    // ---------- 3. UNIVERSITIES: every name in Mary's file must exist in the database ----------
    const dbUniNames = new Set(dbUniversities.map((u) => u.name));
    const maryUniNames = [...new Set(mary.map((r) => r.university))];
    const missingUnis = maryUniNames.filter((n) => !dbUniNames.has(n));
    console.log('\n--- UNIVERSITIES ---');
    console.log('In Mary\'s file:', maryUniNames.length, '| Missing from the database:', missingUnis.length);
    if (missingUnis.length > 0) stopWith(`These universities are not in the database: ${missingUnis.join(' | ')}`);

    // ---------- 4. COURSES: which exist already and which are new ----------
    const dbCourseByName = new Map(dbCourses.map((c) => [c.name, c]));
    const existingCourses = [...maryCourses.keys()].filter((n) => dbCourseByName.has(n));
    const newCourses = [...maryCourses.keys()].filter((n) => !dbCourseByName.has(n));
    const dbOnly = dbCourses.filter((c) => !maryCourses.has(c.name)).map((c) => c.name);
    console.log('\n--- COURSES ---');
    console.log('Already in the database:', existingCourses.length, '| New to add:', newCourses.length);
    console.log('In the database but NOT in Mary\'s file (should be 0):', dbOnly.length, dbOnly.length ? dbOnly.join(' | ') : '');

    // ---------- 5. DIFFERENCES for the courses that already exist ----------
    // [database column, Mary's field, readable label]
    const fieldMap = [
      ['description', 'description', 'Description'],
      ['jamb_combination', 'jamb', 'JAMB subjects'],
      ['olevel_requirements', 'olevel', 'O level requirements'],
      ['salary_range', 'salary', 'Salary range (NGN)'],
      ['usd_salary_range', 'usd', 'Salary range (USD)'],
      ['industry_verticals', 'industries', 'Industries'],
    ];
    const diffRows = []; // each entry is one difference
    for (const name of existingCourses) {
      const db = dbCourseByName.get(name); // what the database holds
      const m = maryCourses.get(name); // what Mary's file holds
      for (const [dbField, maryField, label] of fieldMap) {
        if (clean(db[dbField]) !== clean(m[maryField])) {
          diffRows.push({ course: name, label, current: clean(db[dbField]), mary: clean(m[maryField]) });
        }
      }
    }
    const coursesWithDiffs = new Set(diffRows.map((d) => d.course)).size;
    console.log('\n--- DIFFERENCES FOR THE EXISTING COURSES ---');
    console.log('Differences found:', diffRows.length, 'across', coursesWithDiffs, 'courses (not updated, only listed)');

    // Write the report as a CSV file (the BOM at the start makes Excel show the naira sign correctly)
    fs.mkdirSync('./data', { recursive: true }); // make sure the folder exists
    const lines = ['Course,Field,Current in database,Mary\'s file'];
    for (const d of diffRows) lines.push([d.course, d.label, d.current, d.mary].map(csvCell).join(','));
    fs.writeFileSync(REPORT_PATH, '\uFEFF' + lines.join('\n'), 'utf8');
    console.log('Report saved to', REPORT_PATH);

    // ---------- 6. PAIRS (course + university) ----------
    const keyOf = (course, university) => `${course}|||${university}`; // one text key per pair
    const dbPairByKey = new Map(dbPairs.map((p) => [keyOf(p.course, p.university), p]));
    const maryPairKeys = new Set(mary.map((r) => keyOf(r.course, r.university)));

    const alreadyThere = mary.filter((r) => dbPairByKey.has(keyOf(r.course, r.university)));
    const toAdd = mary.filter((r) => !dbPairByKey.has(keyOf(r.course, r.university)));
    const toHide = dbPairs.filter((p) => !maryPairKeys.has(keyOf(p.course, p.university)));
    const approvedToHide = toHide.filter((p) => p.cutoff_status === 'approved');

    console.log('\n--- COURSE AND UNIVERSITY PAIRS ---');
    console.log('In database now:', dbPairs.length);
    console.log('In Mary\'s file:', mary.length, '| Already in the database:', alreadyThere.length, '| New to add:', toAdd.length);
    console.log('In the database but NOT in Mary\'s file (would be hidden, rows kept):', toHide.length);
    console.log('Approved cutoffs that would be hidden (MUST be 0):', approvedToHide.length);
    if (approvedToHide.length > 0) {
      approvedToHide.forEach((p) => console.log('  DANGER:', p.university, '|', p.course));
      stopWith('An approved cutoff would be hidden. Do not continue. Send this output to Claude.');
    }
    toHide.forEach((p) => console.log('  would hide:', p.university, '|', p.course));

    // ---------- 7. LOCAL NAMES for pairs that exist in both ----------
    const nameChanges = alreadyThere.filter((r) => {
      const p = dbPairByKey.get(keyOf(r.course, r.university));
      return clean(p.localized_course_name) !== r.localName; // the names differ
    });
    const keptApproved = nameChanges.filter((r) => dbPairByKey.get(keyOf(r.course, r.university)).cutoff_status === 'approved');
    const wouldUpdate = nameChanges.length - keptApproved.length;
    console.log('\n--- LOCAL COURSE NAMES ---');
    console.log('Names that would be updated to Mary\'s version:', wouldUpdate);
    console.log('Approved pairs where Mary\'s name differs (our name is KEPT):', keptApproved.length);
    keptApproved.forEach((r) => {
      const p = dbPairByKey.get(keyOf(r.course, r.university));
      console.log(`  ${r.university} | ${r.course} | ours: "${p.localized_course_name}" | Mary: "${r.localName}"`);
    });

    console.log('\nDRY RUN FINISHED. Nothing was changed in the database.');
    process.exit(0); // 0 means success
  } catch (error) {
    console.error('Preview failed:', error.message); // show why it failed
    process.exit(1);
  }
};

preview(); // run it