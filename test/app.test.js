// Tests the real API from sign up to result, against a real Postgres that lives in memory.
// It never touches the live database: the pool below is swapped before any request is made.
// Run: npm test
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

process.env.JWT_SECRET = 'test-secret';
process.env.GEMINI_API_KEY = 'not-a-real-key';
process.env.DATABASE_URL = 'postgres://nobody@127.0.0.1:1/none'; // cannot connect, on purpose

const { default: pool } = await import('../src/config/db.js');
const { default: app } = await import('../src/app.js');
const { QUESTIONS } = await import('../src/config/maryQuestions.js');
const LATER = new Set(Array.from({ length: 9 }, (_, i) => `SSS-SCI-${16 + i}`)); // SSS-SCI-16 to SSS-SCI-24

const memory = new PGlite();
const query = async (text, params) => {
  const r = await memory.query(text, params);
  return { rows: r.rows, rowCount: r.rows.length || r.affectedRows || 0 };
};
pool.query = query;
pool.connect = async () => ({ query, release() {} });

let server;
let base;

before(async () => {
  await memory.exec(`
    CREATE TABLE users (id SERIAL PRIMARY KEY, full_name VARCHAR(150), email VARCHAR(150) UNIQUE, password_hash TEXT,
      level VARCHAR(10), department VARCHAR(20), assessment_locked BOOLEAN DEFAULT false, science_score DECIMAL(5,2),
      commercial_score DECIMAL(5,2), arts_score DECIMAL(5,2), recommended_track VARCHAR(20), terms_accepted_at TIMESTAMPTZ, is_reviewer BOOLEAN DEFAULT false);
    CREATE TABLE courses (id SERIAL PRIMARY KEY, name TEXT, description TEXT, primary_track VARCHAR(20));
    CREATE TABLE interest_items (id SERIAL PRIMARY KEY, code VARCHAR(20) UNIQUE, level VARCHAR(10), status VARCHAR(10) DEFAULT 'live',
      track VARCHAR(20), item_text TEXT, display_order INT);
    CREATE TABLE course_groups (id SERIAL PRIMARY KEY, department VARCHAR(20), name VARCHAR(100) UNIQUE, display_order INT);
    CREATE TABLE course_group_members (group_id INT, course_id INT);
    CREATE TABLE interest_item_groups (item_id INT, group_id INT);
    CREATE TABLE user_group_scores (user_id INT, group_id INT, score NUMERIC(5,1), rank INT, PRIMARY KEY (user_id, group_id));
    -- the old senior questions are still in the live database, and nobody may ever get them again
    INSERT INTO interest_items (level, track, item_text, display_order)
      SELECT 'SSS', (ARRAY['Science','Commercial','Arts'])[1 + n % 3], 'OLD ' || n, n FROM generate_series(1, 24) n;
  `);
  let order = 0;
  // Mary's last 9 Science questions are held back, so a test below can watch Science open.
  for (const [code, department, group, text] of QUESTIONS.filter((q) => !LATER.has(q[0]))) await addQuestion(code, department, group, text, order += 1);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

// Saves a question the way loadQuestions.js does: juniors live, seniors with an empty level and a group.
async function addQuestion(code, department, group, text, order) {
  const { rows: [item] } = await query(
    'INSERT INTO interest_items (code, level, status, track, item_text, display_order) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
    [code, group ? null : 'JSS', group ? 'waiting' : 'live', department, text, order]);
  if (!group) return;
  const { rows: [g] } = await query(
    `INSERT INTO course_groups (department, name, display_order) VALUES ($1, $2, $3)
     ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [department, group, order]);
  await query('INSERT INTO interest_item_groups VALUES ($1, $2)', [item.id, g.id]);
}

async function call(path, { token, body, raw } = {}) {
  const res = await fetch(base + path, {
    method: body !== undefined || raw !== undefined ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: raw ?? (body && JSON.stringify(body)),
  });
  return { status: res.status, data: await res.json() };
}
let n = 0;
async function student(level, department) {
  const { status, data } = await call('/auth/signup', {
    body: { full_name: 'Ada Obi', email: `ada${n += 1}@example.com`, password: 'password123', level, accept_terms: true } });
  assert.equal(status, 201);
  if (department) assert.equal((await call('/aptitude/department', { token: data.token, body: { department } })).status, 200);
  return data.token;
}
const itemsOf = (data) => data.sections.flatMap((s) => s.items);
const locked = async (token) => (await call('/auth/me', { token })).data.user.assessment_locked;

test('a junior gets 21 questions and a department suggestion', async () => {
  const token = await student('JSS');
  const { data } = await call('/aptitude/items', { token });
  assert.equal(data.test, 'tracks');
  assert.equal(data.count, 21);
  const ratings = data.sections.flatMap((s) => s.items.map((i) => ({ item_id: i.id, rating: s.track === 'Arts' ? 5 : 1 })));
  const done = await call('/aptitude/submit-ratings', { token, body: { ratings } });
  assert.equal(done.data.recommended_track, 'Arts');
  assert.deepEqual(done.data.scores, { Science: 0, Commercial: 0, Arts: 100 });
  assert.equal((await call('/aptitude/result', { token })).data.recommended_track, 'Arts');
  assert.equal((await call('/aptitude/submit-ratings', { token, body: { ratings } })).status, 403); // only once
});

test('a junior with a close call chooses, and is not locked before choosing', async () => {
  const token = await student('JSS');
  const ratings = itemsOf((await call('/aptitude/items', { token })).data).map((i) => ({ item_id: i.id, rating: 3 }));
  const tie = await call('/aptitude/submit-ratings', { token, body: { ratings } });
  assert.equal(tie.data.tie, true);
  assert.equal(await locked(token), false);
  const done = await call('/aptitude/submit-ratings', { token, body: { ratings, chosen_track: 'Science' } });
  assert.equal(done.data.recommended_track, 'Science');
});

for (const department of ['Commercial', 'Arts']) {
  test(`a senior in ${department} gets only ${department} questions and ranked groups`, async () => {
    const token = await student('SSS', department);
    const { data } = await call('/aptitude/items?level=SSS', { token }); // the old way of asking changes nothing
    assert.equal(data.test, 'groups');
    assert.equal(data.count, 15);
    const mine = QUESTIONS.filter((q) => q[1] === department && q[2]);
    assert.deepEqual(itemsOf(data).map((i) => i.item_text).sort(), mine.map((q) => q[3]).sort());

    const favourite = mine.at(-1)[2]; // love everything in one group, nothing else
    const loved = new Set(mine.filter((q) => q[2] === favourite).map((q) => q[3]));
    const ratings = itemsOf(data).map((i) => ({ item_id: i.id, rating: loved.has(i.item_text) ? 5 : 1 }));
    assert.equal((await call('/aptitude/submit-ratings', { token, body: { ratings: ratings.slice(1) } })).status, 400); // one missing
    assert.equal((await call('/aptitude/submit-ratings', { token, body: { ratings } })).status, 200);

    const result = (await call('/aptitude/result', { token })).data;
    assert.equal(result.department, department);
    assert.equal(result.groups[0].name, favourite);
    assert.equal(result.groups[0].score, 100);
    assert.equal(result.groups[1].score, 0);
    assert.equal('recommended_track' in result, false); // a senior is never given a department
  });
}

test('a senior with no department is asked for one', async () => {
  const token = await student('SSS');
  const { status, data } = await call('/aptitude/items', { token });
  assert.equal(status, 409);
  assert.equal(data.code, 'DEPARTMENT_NEEDED');
});

test('Science waits, keeps the one attempt, and opens by itself when the 9 questions arrive', async () => {
  const token = await student('SSS', 'Science');
  for (const path of ['/aptitude/items', '/aptitude/items?level=SSS']) {
    const { status, data } = await call(path, { token });
    assert.equal(status, 409);
    assert.equal(data.code, 'DEPARTMENT_NOT_READY');
  }
  // Even the old senior questions, sent by hand, are refused.
  const { rows: old } = await query("SELECT id FROM interest_items WHERE level = 'SSS'");
  const sneaky = await call('/aptitude/submit-ratings', { token, body: { ratings: old.map((r) => ({ item_id: r.id, rating: 3 })) } });
  assert.equal(sneaky.data.code, 'DEPARTMENT_NOT_READY');
  assert.equal(await locked(token), false);

  const last = QUESTIONS.filter((q) => LATER.has(q[0]));
  assert.equal(last.length, 9);
  for (const [i, [code, department, group, text]] of last.entries()) await addQuestion(code, department, group, text, 100 + i);

  const { data } = await call('/aptitude/items', { token }); // same student, no new account needed
  assert.equal(data.count, 24);
  assert.deepEqual(itemsOf(data).map((i) => i.item_text).sort(), QUESTIONS.filter((q) => q[1] === 'Science' && q[2]).map((q) => q[3]).sort());
  const ratings = itemsOf(data).map((i) => ({ item_id: i.id, rating: 4 }));
  assert.equal((await call('/aptitude/submit-ratings', { token, body: { ratings } })).status, 200);
  assert.equal((await call('/aptitude/result', { token })).data.groups.length, 8);
});

test('broken requests get a clear answer, never a server error', async () => {
  const token = await student('JSS');
  assert.equal((await call('/courses/abc')).status, 404);
  assert.equal((await call('/courses/99999999999/universities')).status, 404);
  assert.equal((await call('/courses/5')).status, 404);
  assert.equal((await call('/nothing-here')).status, 404);
  assert.equal((await call('/auth/login', { raw: '{broken' })).status, 400);
  assert.equal((await call('/auth/login', { raw: '' })).status, 400);
  assert.equal((await call('/aptitude/submit-ratings', { token, raw: '' })).status, 400);
});

test('Olu needs a login, a real message, a short message, and stops at the daily limit', async () => {
  assert.equal((await call('/chat', { body: { message: 'Hi' } })).status, 401);
  const token = await student('JSS');
  assert.equal((await call('/chat', { token, raw: '' })).status, 400);
  assert.equal((await call('/chat', { token, body: { message: 'a'.repeat(501) } })).status, 400);
  for (let i = 0; i < 18; i += 1) await call('/chat', { token, body: {} });
  assert.equal((await call('/chat', { token, body: {} })).status, 429);
  assert.equal((await call('/chat', { token: await student('JSS'), body: {} })).status, 400); // another student is not affected
});
