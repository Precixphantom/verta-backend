// Tests the crawler and the review page's API together, against a Postgres that lives in memory.
// No real website and no live database is touched. Run: npm test
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'test-secret';
process.env.GEMINI_API_KEY = 'not-a-real-key';
process.env.DATABASE_URL = 'postgres://nobody@127.0.0.1:1/none'; // cannot connect, on purpose

const { default: pool } = await import('../src/config/db.js');
const { default: app } = await import('../src/app.js');
const { PHASE7_SQL } = await import('../src/config/migrate_phase7.js');
const { PHASE8_SQL } = await import('../src/config/migrate_phase8.js');
const { crawlSource, currentSession } = await import('../src/crawler/crawl.js');
const { parseAAU, parseMinimum, parseUI, parseUNILAG } = await import('../src/crawler/parsers.js');
const { clean, matcher } = await import('../src/crawler/matchCourse.js');
const { isAllowed } = await import('../src/crawler/robots.js');

const memory = new PGlite();
const query = async (text, params) => {
  const r = params ? await memory.query(text, params) : (await memory.exec(text)).at(-1);
  return { rows: r.rows, rowCount: r.rows.length || r.affectedRows || 0 };
};
pool.query = query;
pool.connect = async () => ({ query, release() {} });

let server;
let base;
const token = (id) => jwt.sign({ id }, 'test-secret');
const call = async (path, { as = 1, method = 'GET', body } = {}) => {
  const res = await fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...(as && { Authorization: `Bearer ${token(as)}` }) }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};
const post = (path, body, as) => call(path, { method: 'POST', body, as });
const marksOf = async (status = 'pending') => (await call(`/review/cutoffs?status=${status}`)).data.marks;
const seen = async (course, university) => (await call(`/courses/${course}/universities`)).data.universities.find((u) => u.id === university);

before(async () => {
  await memory.exec(`
    CREATE TABLE users (id SERIAL PRIMARY KEY, full_name TEXT, email TEXT, password_hash TEXT, level TEXT, department TEXT, assessment_locked BOOLEAN,
      science_score NUMERIC, commercial_score NUMERIC, arts_score NUMERIC, recommended_track TEXT);
    CREATE TABLE courses (id SERIAL PRIMARY KEY, name TEXT);
    CREATE TABLE universities (id SERIAL PRIMARY KEY, name TEXT, state TEXT, type TEXT, accreditation_status TEXT);
    CREATE TABLE course_university (id SERIAL PRIMARY KEY, course_id INT, university_id INT, utme_cutoff INT, post_utme_cutoff INT,
      duration_years INT, localized_course_name TEXT, is_offered BOOLEAN DEFAULT TRUE, aggregate_cutoff NUMERIC, cutoff_session VARCHAR(20),
      cutoff_source_url TEXT, cutoff_status VARCHAR(20) DEFAULT 'unverified', cutoff_updated_at TIMESTAMP);
    CREATE TABLE cutoff_updates (id SERIAL PRIMARY KEY, course_university_id INT, raw_university TEXT, raw_course TEXT, session VARCHAR(20) NOT NULL,
      utme_cutoff INT, post_utme_cutoff NUMERIC, source_url TEXT NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'pending', found_at TIMESTAMP DEFAULT NOW(),
      reviewed_by VARCHAR(100), reviewed_at TIMESTAMP, aggregate_cutoff NUMERIC, category VARCHAR(30) DEFAULT 'merit');
    INSERT INTO users (full_name, email) VALUES ('Reviewer', 'reviewer@example.com'), ('Student', 'student@example.com');
    INSERT INTO courses (name) VALUES ('Law'), ('Accounting'), ('Business Administration');
    INSERT INTO universities (name, state, type) VALUES ('University of Lagos (UNILAG)', 'Lagos', 'Federal'), ('Ambrose Alli University (AAU)', 'Edo', 'State');
    INSERT INTO course_university (course_id, university_id, utme_cutoff) SELECT c.id, u.id, 199 FROM universities u, courses c ORDER BY u.id, c.id; -- 199: old made up numbers
  `);
  await memory.exec(PHASE7_SQL);
  await memory.exec(PHASE7_SQL); // running it twice is safe
  await memory.exec(PHASE8_SQL);
  await memory.exec('UPDATE users SET is_reviewer = TRUE WHERE id = 1');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

const table = (rows) => `<table>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
const site = (html, { status = 200, robots = '' } = {}) => async (url) =>
  (url.endsWith('/robots.txt') ? new Response(robots) : new Response(`${html} 2025/2026 and 2026/2027`, { status }));
const unilag = { key: 'UNILAG', name: 'University of Lagos (UNILAG)', raw: 'University of Lagos', parse: parseUNILAG, minRows: 2, session: '2026/2027', url: 'https://unilag.example/marks' };
const now = new Date('2026-12-31');

test('the readers understand each kind of page', () => {
  assert.deepEqual(parseUI(table([['Faculty', 'Programme', 'Merit', 'Catchment', 'ELDS'], ['Law', 'Law', '71', '70', '69'], ['Common Law', '60.5', '1', '1']]))
    .map((m) => [m.course, m.aggregate]), [['Law', 71], ['Common Law', 60.5]]);
  assert.deepEqual(parseUNILAG(table([['FACULTY OF LAW'], ['PROGRAMMES', 'MERIT'], ['LAW', '79.125', '1'], ['MUSIC', 'NIL', '']])).map((m) => m.course), ['LAW']);
  const aau = [['S/N', 'FACULTIES', 'DEPARTMENTS', 'RECOMMENDED CUT-OFF MARK (SCREENING)', 'JAMB SCORE']];
  assert.deepEqual(parseAAU(table([...aau, ['1.', 'LAW', 'i. Law', '65', '260 and above'], ['', 'ii. Nursing Science', '48', '190 and above'], ['', 'iii. MBBS', '\u2013', '\u2013']]))
    .map((m) => [m.course, m.utme, m.aggregate]), [['Law', 260, null], ['Nursing Science', 190, null]]);
  assert.equal(parseMinimum('<p>a minimum score of 195 in the 2026 UTME</p>')[0].utme, 195);
  assert.equal(parseMinimum('<p>first choice in the 2026 UTME and scored 160 and above</p>')[0].utme, 160);
});

test('a strange page stops the reader', () => {
  assert.throws(() => parseUI(table([['Law', 'Law', '710', '1', '1']])), /do not understand/);
  assert.throws(() => parseUNILAG(table([['LAW', 'seventy']])), /do not understand/);
  assert.throws(() => parseAAU(table([['', '', '', '', 'JAMB SCORE'], ['', 'i. Law', '65', '160 and above']])), /do not understand/); // columns disagree
  assert.throws(() => parseMinimum('<p>minimum score of 195 in the UTME. Law: minimum score of 250 in the UTME</p>'), /more than one/);
  for (const [text, score] of [['Only candidates who scored 200 or above in the 2025 UTME are eligible', 200],
    ['Admittable Minimum UTME Scores (RIAMUS) generally known as Cut-off Mark for this cycle into Covenant University is 200.', 200],
    ['2026/2027 UTME Aggregate Score NOT lower than 170.', 170]]) assert.equal(parseMinimum(`<p>${text}</p>`)[0].utme, score);
  assert.throws(() => parseMinimum('<p>Welcome</p>'), /could not find/);
});

test('typed marks are refused once the school replaces the scan', async () => {
  const { readSource } = await import('../src/crawler/crawl.js');
  const { createHash } = await import('node:crypto');
  const typed = { sha256: createHash('sha256').update('the scan 2025/2026 and 2026/2027').digest('hex'), marks: [1, 2] };
  assert.deepEqual(await readSource({ ...unilag, typed }, site('the scan')), [1, 2]);
  await assert.rejects(readSource({ ...unilag, typed }, site('another scan')), /typed out again/);
});

test('course names are only linked when sure', () => {
  assert.equal(clean('B.Sc.(Ed) Biology'), 'education and biology');
  assert.equal(clean('B.Agric. Economics'), 'agricultural economics'); // not Economics
  assert.equal(clean('BUSINESS ADMIN.'), 'business administration');
  assert.equal(clean('B.Sc. Economics'), 'economics');
  const pairs = [{ id: 1, course: 'Accounting' }, { id: 2, course: 'Law', local: 'Common Law' }];
  assert.equal(matcher(pairs, ['Common Law'])('COMMON LAW'), 2);
  assert.equal(matcher(pairs, ['Music'])('Music'), null);
  assert.equal(matcher(pairs, ['Accounting', 'Accounting'])('Accounting'), null); // on the page twice
});

test('robots.txt is respected', () => {
  const rules = 'User-agent: Other\nDisallow: /\n\nUser-agent: *\nDisallow: /private/\nAllow: /private/ok\nDisallow: /*.pdf$';
  assert.equal(isAllowed(rules, '/news'), true);
  assert.equal(isAllowed(rules, '/private/x'), false);
  assert.equal(isAllowed(rules, '/private/ok'), true);
  assert.equal(isAllowed(rules, '/a.pdf'), false);
  assert.equal(isAllowed(rules, '/a.pdf?x'), true);
  assert.equal(isAllowed('', '/anything'), true);
});

test('only reviewers get in', async () => {
  assert.equal((await call('/review/cutoffs', { as: null })).status, 401);
  assert.equal((await call('/review/cutoffs', { as: 2 })).data.code, 'NOT_A_REVIEWER');
  assert.equal((await post('/review/cutoffs/1/approve', {}, 2)).status, 403);
  assert.equal((await call('/auth/me', { as: 2 })).data.user.is_reviewer, false);
});

test('from the school page, through a reviewer, to the student', async () => {
  const page = table([['LAW', '79.125'], ['BUSINESS ADMIN.', '66.725'], ['ACCOUNTANCY AND TAX', '70']]);
  const run = await crawlSource(unilag, { fetchPage: site(page), now });
  assert.deepEqual([run.ok, run.found, run.added, run.message], [true, 3, 3, null]);
  await query('UPDATE cutoff_updates SET course_university_id = NULL, university_id = NULL'); // how the first crawler saved them
  assert.equal((await crawlSource(unilag, { fetchPage: site(page), now })).added, 0); // next week, nothing new

  let marks = await marksOf();
  assert.deepEqual(marks.map((m) => m.course), ['Law', 'Business Administration', null]); // the unsure one is last
  assert.equal((await seen(1, 1)).aggregate_cutoff, null); // students see nothing yet
  assert.equal((await seen(1, 1)).utme_cutoff, null); // nor the old made up number

  assert.equal((await post(`/review/cutoffs/${marks[0].id}/approve`)).status, 200);
  assert.equal((await post(`/review/cutoffs/${marks[0].id}/approve`)).status, 409); // only once
  const live = await seen(1, 1);
  assert.deepEqual([live.aggregate_cutoff, live.cutoff_status, live.cutoff_session], [79.125, 'approved', '2026/2027']);
  assert.ok(live.cutoff_updated_at);
  assert.equal((await marksOf('approved'))[0].reviewed_by, 'reviewer@example.com');

  // The unsure one needs a course, and it must be at the same university.
  const unsure = marks[2];
  assert.equal((await post(`/review/cutoffs/${unsure.id}/approve`)).status, 400);
  assert.equal((await post(`/review/cutoffs/${unsure.id}/approve`, { course_university_id: 5 })).status, 400); // AAU
  const { courses } = (await call(`/review/universities/${unsure.university_id}/courses`)).data;
  const accounting = courses.find((c) => c.name === 'Accounting').course_university_id;
  assert.equal((await post(`/review/cutoffs/${unsure.id}/approve`, { course_university_id: accounting })).status, 200);
  assert.equal((await seen(2, 1)).aggregate_cutoff, 70);

  // Undo takes it off the app. A rejected mark stays away the week after.
  assert.equal((await post(`/review/cutoffs/${marks[0].id}/undo`)).status, 200);
  assert.deepEqual([(await seen(1, 1)).aggregate_cutoff, (await seen(1, 1)).cutoff_status], [null, 'unverified']);
  assert.equal((await post(`/review/cutoffs/${marks[1].id}/reject`)).status, 200);
  assert.equal((await crawlSource(unilag, { fetchPage: site(page), now })).added, 0);

  // A changed number is a new mark to check.
  assert.equal((await crawlSource(unilag, { fetchPage: site(page.replace('79.125', '80')), now })).added, 1);
  marks = await marksOf();
  assert.deepEqual(marks.map((m) => m.aggregate_cutoff), [79.125, 80]);
});

test('a school minimum never replaces a mark for one course', async () => {
  const aau = { ...unilag, key: 'AAU', name: 'Ambrose Alli University (AAU)', raw: 'Ambrose Alli University', parse: parseAAU, minRows: 1 };
  await crawlSource(aau, { fetchPage: site(table([['', '', '', '', 'JAMB SCORE'], ['1', 'LAW', 'i. Law', '65', '260 and above']])), now });
  await crawlSource({ ...aau, key: 'MIN', parse: parseMinimum }, { fetchPage: site('minimum score of 160 in the 2026 UTME'), now });
  const waiting = (await marksOf()).filter((m) => m.utme_cutoff);
  for (const m of waiting) assert.equal((await post(`/review/cutoffs/${m.id}/approve`)).status, 200);
  const law = await seen(1, 2);
  assert.deepEqual([law.utme_cutoff, law.utme_is_general, law.cutoff_status], [260, false, 'unverified']);
  assert.deepEqual([(await seen(2, 2)).utme_cutoff, (await seen(2, 2)).utme_is_general], [160, true]);
  assert.equal((await seen(2, 1)).utme_cutoff, null); // the other university is untouched

  await post(`/review/cutoffs/${waiting.find((m) => m.category === 'utme_all').id}/undo`);
  assert.equal((await seen(2, 2)).utme_cutoff, null);
  assert.equal((await seen(1, 2)).utme_cutoff, 260);
});

test('an older session cannot replace a newer one', async () => {
  const old = { ...unilag, session: '2025/2026' };
  await crawlSource(old, { fetchPage: site(table([['ACCOUNTING', '50'], ['LAW', '51']])), now });
  const mark = (await marksOf()).find((m) => m.aggregate_cutoff === 50);
  assert.equal((await post(`/review/cutoffs/${mark.id}/approve`)).status, 409);
});

test('a broken site is written down and saves nothing', async () => {
  const before = (await marksOf()).length;
  for (const [page, words] of [[site('', { status: 503 }), /503/], [site(table([['LAW', '1']])), /Only 1 marks/],
    [site('', { robots: 'User-agent: *\nDisallow: /' }), /asks robots/], [async () => { throw new Error('fetch failed'); }, /fetch failed/]]) {
    const run = await crawlSource(unilag, { fetchPage: page, now });
    assert.equal(run.ok, false);
    assert.match(run.message, words);
  }
  assert.equal((await marksOf()).length, before);
  const last = (await call('/review/cutoffs')).data.runs.find((r) => r.source === 'UNILAG');
  assert.equal(last.ok, false);

  const page = site(table([['LAW', '80'], ['ACCOUNTING', '70']]));
  assert.match((await crawlSource(unilag, { fetchPage: page, now: new Date('2027-07-02') })).message, /2027\/2028/); // time for a new address
  assert.equal(currentSession(now), '2026/2027');
});

test('a school known to block us is a note, and every other problem is still a failure', async () => {
  const at = async (source, status) => {
    const run = await crawlSource(source, { fetchPage: site('', { status }), now });
    return [run.ok, run.blocked];
  };
  const covenant = { ...unilag, key: 'COVENANT', blocks: true };
  assert.deepEqual(await at(covenant, 403), [false, true]);
  assert.deepEqual(await at(covenant, 500), [false, false]);
  assert.deepEqual(await at(unilag, 403), [false, false]);
});

test('Covenant is typed by hand: no visit, no second copy, and never under a new session', async () => {
  const { SOURCES } = await import('../src/crawler/sources.js');
  const typed = SOURCES.find((s) => s.key === 'COVENANT');
  const fetchPage = async () => { throw new Error('the page was visited'); };
  const covenant = { ...typed, name: unilag.name }; // the test database has no Covenant
  // The crawler got in once and saved the mark before it was typed.
  const { typed: _, ...read } = covenant;
  const page = site('Minimum UTME Scores (RIAMUS) generally known as Cut-off Mark for this year is 200. 2026/2027');
  assert.equal((await crawlSource({ ...read, parse: parseMinimum }, { fetchPage: page, now })).added, 1);
  const again = await crawlSource(covenant, { fetchPage, now });
  assert.deepEqual([again.ok, again.found, again.added], [true, 1, 0]);
  const next = await crawlSource({ ...covenant, session: '2027/2028' }, { fetchPage, now });
  assert.equal(next.ok, false);
  assert.match(next.message, /typed for 2026\/2027/);
});

test('the page must still be for the session in pages.json', async () => {
  const { readSource } = await import('../src/crawler/crawl.js');
  const next = async (url) => new Response(url.endsWith('robots.txt') ? '' : table([['LAW', '80'], ['TAX', '1']]) + ' 2027/2028');
  await assert.rejects(readSource(unilag, next), /no longer mentions 2026\/2027/);
});

test('a typing mistake in pages.json is explained', async () => {
  const { SOURCES, buildSources } = await import('../src/crawler/sources.js');
  const pages = Object.fromEntries(SOURCES.map((s) => [s.key, { session: s.session, url: s.url }]));
  assert.equal(buildSources(JSON.stringify(pages)).length, SOURCES.length);
  assert.throws(() => buildSources('{ "UI": '), /missing quote or comma/);
  assert.throws(() => buildSources(JSON.stringify({ ...pages, UI: { ...pages.UI, session: '2027' } })), /session for UI/);
  assert.throws(() => buildSources(JSON.stringify({ ...pages, UI: { ...pages.UI, url: 'ui.edu.ng' } })), /address for UI/);
});

test('approve all takes one school, and leaves out typed, unmatched and doubled marks', async () => {
  const { SOURCES } = await import('../src/crawler/sources.js');
  const page = SOURCES.find((s) => s.key === 'UNILAG').url;
  const scan = SOURCES.find((s) => s.key === 'UNIOSUN').url;
  await query('DELETE FROM cutoff_updates');
  await query(`UPDATE course_university SET aggregate_cutoff = NULL, cutoff_session = NULL, cutoff_status = 'unverified',
               utme_cutoff = NULL, utme_session = NULL, utme_is_general = FALSE`);
  const add = async (course, pair, mark, url = page, school = 1) => (await query(
    `INSERT INTO cutoff_updates (university_id, raw_university, raw_course, course_university_id, aggregate_cutoff, session, source_url)
     VALUES ($1, $2, $3, $4, $5, '2026/2027', $6) RETURNING id`, [school, `School ${school}`, course, pair, mark, url])).rows[0].id;
  const law = await add('LAW', 1, 70);
  const rest = [await add('ACC', 2, 60), await add('ACC again', 2, 61), await add('UNKNOWN', null, 50), await add('SCAN', 3, 55, scan)];
  const other = await add('LAW', 4, 70, page, 2);

  assert.equal((await call('/courses/1/universities')).data.universities.find((u) => u.id === 1).aggregate_missing, 'waiting');
  assert.equal((await post('/review/approve-all', { ids: [law] }, 2)).status, 403);
  for (const ids of [undefined, [], ['1'], [1.5]]) assert.equal((await post('/review/approve-all', { ids })).status, 400);
  assert.equal((await post('/review/approve-all', { ids: [law, other] })).status, 400); // two schools
  assert.equal((await seen(1, 1)).aggregate_cutoff, null);

  assert.deepEqual((await post('/review/approve-all', { ids: [law, ...rest] })).data, { approved: [law], left: 4 });
  assert.equal((await seen(1, 1)).aggregate_cutoff, 70);
  assert.equal((await seen(3, 1)).aggregate_missing, 'waiting');
  assert.equal((await seen(1, 1)).utme_missing, 'none');
  const marks = await marksOf();
  assert.equal(marks.find((m) => m.raw_course === 'SCAN').together, false);
});

test('a school minimum waits for a course that has its own higher mark', async () => {
  await query('DELETE FROM cutoff_updates');
  await query(`INSERT INTO cutoff_updates (university_id, raw_university, raw_course, course_university_id, category, utme_cutoff, session, source_url)
    VALUES (2, 'S', 'Law', 4, 'utme', 200, '2026/2027', 'https://x'), (2, 'S', 'All courses', NULL, 'utme_all', 160, '2026/2027', 'https://x')`);
  const all = (await marksOf()).find((m) => m.category === 'utme_all');
  assert.equal((await post(`/review/cutoffs/${all.id}/approve`)).status, 200);
  assert.deepEqual([(await seen(1, 2)).utme_cutoff, (await seen(1, 2)).utme_missing], [null, 'waiting']);
  assert.equal((await seen(2, 2)).utme_cutoff, 160);
});
