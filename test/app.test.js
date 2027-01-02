// Tests the real API from sign up to result, against a real Postgres that lives in memory.
// It never touches the live database: the pool below is swapped before any request is made.
// Run: npm test
import { after, before, test } from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { PGlite } from '@electric-sql/pglite';

process.env.JWT_SECRET = 'test-secret';
process.env.GEMINI_API_KEY = 'not-a-real-key';
process.env.DATABASE_URL = 'postgres://nobody@127.0.0.1:1/none'; // cannot connect, on purpose

const { default: pool } = await import('../src/config/db.js');
const { default: app } = await import('../src/app.js');
const { QUESTIONS } = await import('../src/config/maryQuestions.js');
const { resetEmail } = await import('../src/services/resetEmail.js');
const { PHASE8_SQL } = await import('../src/config/migrate_phase8.js');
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
  await memory.exec(PHASE8_SQL);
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

async function call(path, { token, body, raw, method } = {}) {
  const res = await fetch(base + path, {
    method: method ?? (body !== undefined || raw !== undefined ? 'POST' : 'GET'),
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

test('a student can change their own name, and nothing else through that route', async () => {
  const token = await student('JSS');
  const other = await student('JSS');
  const change = (body) => call('/auth/me', { token, method: 'PATCH', body });
  assert.equal((await change({ full_name: '  Ada Okafor ', level: 'SSS', is_reviewer: true })).data.user.full_name, 'Ada Okafor');
  const { user } = (await call('/auth/me', { token })).data;
  assert.deepEqual([user.full_name, user.level, user.is_reviewer], ['Ada Okafor', 'JSS', false]);
  assert.equal((await call('/auth/me', { token: other })).data.user.full_name, 'Ada Obi');
  for (const full_name of ['   ', 5, undefined, 'a'.repeat(151)]) assert.equal((await change({ full_name })).status, 400);
  assert.equal((await call('/auth/me', { method: 'PATCH', body: { full_name: 'X' } })).status, 401);
});

test('a password change needs the current password, then only the new one works', async () => {
  let token = await student('JSS');
  const { email } = (await call('/auth/me', { token })).data.user;
  const change = (current_password, new_password) => call('/auth/password', { token, body: { current_password, new_password } });
  const login = async (password) => (await call('/auth/login', { body: { email, password } })).status;

  const wrong = await change('not-my-password', 'new-password1');
  assert.deepEqual([wrong.status, wrong.data.code], [400, 'WRONG_PASSWORD']); // 401 would log the student out
  assert.equal((await change('password123', 'short')).status, 400);
  assert.equal((await change('password123', 'a'.repeat(73))).status, 400);
  assert.equal((await call('/auth/password', { body: {} })).status, 401);
  assert.equal(await login('password123'), 200); // nothing changed yet

  assert.equal((await change('password123', 'new-password1')).status, 200);
  assert.equal(await login('password123'), 401);
  assert.equal(await login('new-password1'), 200);
  token = (await call('/auth/login', { body: { email, password: 'new-password1' } })).data.token;

  for (let i = 0; i < 8; i += 1) await change('guess', 'new-password2'); // with the 3 failed tries above, that is over 10
  assert.equal((await change('new-password1', 'new-password2')).status, 429);
});

test('a password change ends every other login, and this phone gets a new one', async () => {
  const here = await student('JSS');
  const { email } = (await call('/auth/me', { token: here })).data.user;
  const other = (await call('/auth/login', { body: { email, password: 'password123' } })).data.token;
  const stranger = await student('JSS');
  const me = async (token) => (await call('/auth/me', { token })).status;
  assert.equal(await me(other), 200);

  const { data } = await call('/auth/password', { token: here, body: { current_password: 'password123', new_password: 'new-password1' } });
  assert.deepEqual([await me(other), await me(here), await me(data.token), await me(stranger)], [401, 401, 200, 200]);
});

test('a login from before the password mark still works', async () => {
  const { id } = (await call('/auth/me', { token: await student('JSS') })).data.user;
  assert.equal((await call('/auth/me', { token: jwt.sign({ id }, 'test-secret') })).status, 200);
});

test('a deleted account is logged out on every route', async () => {
  const token = await student('SSS', 'Arts');
  const { id } = (await call('/auth/me', { token })).data.user;
  await query('DELETE FROM users WHERE id = $1', [id]);
  for (const path of ['/auth/me', '/aptitude/items', '/aptitude/result', '/review/cutoffs']) assert.equal((await call(path, { token })).status, 401);
});

test('sign up refuses a fake email and hidden characters, with a message that helps', async () => {
  const body = { full_name: 'Ada Obi', email: 'hidden@example.com', password: 'password123', level: 'JSS', accept_terms: true };
  const tryIt = (change) => call('/auth/signup', { body: { ...body, ...change } });
  for (const email of ['ada', 'ada@example', 'ada obi@example.com', '@example.com', 'a\u0000da@example.com']) {
    const { status, data } = await tryIt({ email });
    assert.deepEqual([status, data.message], [400, 'Enter an email like you@example.com']);
  }
  const hidden = await tryIt({ full_name: 'Ada\u0000 Obi' });
  assert.equal(hidden.status, 400);
  assert.match(hidden.data.message, /hidden character/);
  const { status, data } = await tryIt({ full_name: 'Adé Ọbí-O’Neil' }); // real names are fine
  assert.equal(status, 201);
  assert.equal((await call('/auth/me', { token: data.token, method: 'PATCH', body: { full_name: 'A\u0007da' } })).status, 400);
  assert.equal((await call('/auth/login', { body: { email: 'a\u0000@example.com', password: 'password123' } })).status, 401);
});

test('each network has its own sign up limit on Render, and a made up address does not get round it', async () => {
  // The list of addresses as it reaches the app on Render: the visitor, then Cloudflare, then Render's inner address.
  const left = async (visitor) => {
    const res = await fetch(`${base}/auth/signup`, { method: 'POST', headers: { 'X-Forwarded-For': `${visitor}, 172.71.1.1, 10.26.1.1` } });
    return [res.headers.get('x-ratelimit-limit'), res.headers.get('x-ratelimit-remaining')];
  };
  assert.deepEqual(await left('102.89.1.1'), ['1000', '999']);
  assert.deepEqual(await left('105.112.2.2'), ['1000', '999']);
  assert.deepEqual(await left('9.9.9.9, 102.89.1.1'), ['1000', '998']);
});

test('a forgotten password: the emailed link works once, and logs every phone out', async (t) => {
  const token = await student('JSS');
  const { email } = (await call('/auth/me', { token })).data.user;
  const forgot = (body, origin) => fetch(`${base}/auth/forgot`, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...(origin && { Origin: origin }) } })
    .then(async (r) => ({ status: r.status, data: await r.json() }));
  const reset = (body) => call('/auth/reset', { body });
  const login = async (password) => (await call('/auth/login', { body: { email, password } })).status;
  assert.equal((await forgot({ email })).data.code, 'RESET_NOT_READY'); // before Render has the two settings

  // A pretend Apps Script that writes down what it was asked to send.
  const sent = [];
  let works = true;
  const script = http.createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    sent.push(JSON.parse(body));
    res.end(works ? '{"sent":true}' : '<html>Sign in</html>');
  }).listen(0);
  process.env.RESET_MAIL_URL = `http://127.0.0.1:${script.address().port}`;
  process.env.RESET_MAIL_SECRET = 'mail-secret';
  t.after(() => { script.close(); delete process.env.RESET_MAIL_URL; });

  const found = await forgot({ email: ` ${email.toUpperCase()} ` }, 'https://evil.example.com');
  const nobody = await forgot({ email: 'nobody@example.com' });
  assert.deepEqual(found, nobody); // the answer does not tell who has an account
  assert.equal(found.status, 200);
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].to, sent[0].secret, sent[0].subject], [email, 'mail-secret', 'Reset your Verta password']);
  assert.ok(sent[0].text.includes('Hi Ada,') && sent[0].html.includes('Hi Ada,'));
  const [, site, code] = sent[0].text.match(/(https:\S+)\/reset-password#(\S+)/);
  assert.equal(site, 'https://verta-vee.vercel.app'); // never the site a stranger asked from

  works = false;
  assert.equal((await forgot({ email })).status, 500); // the student is told, not left waiting
  assert.equal((await forgot({ email })).status, 429);
  assert.equal((await forgot({ email: 'ada' })).status, 400);

  assert.equal((await call('/auth/me', { token: code })).status, 401); // a link is not a login
  for (const wrong of [token, 'nonsense', code.slice(0, -2)]) assert.equal((await reset({ token: wrong, new_password: 'new-password1' })).data.code, 'LINK_ENDED');
  assert.equal((await reset({ token: code, new_password: 'short' })).status, 400);
  assert.equal((await reset({ token: code, new_password: 'new-password1' })).status, 200);
  assert.equal((await reset({ token: code, new_password: 'new-password2' })).data.code, 'LINK_ENDED'); // only once
  assert.deepEqual([await login('new-password1'), await login('password123')], [200, 401]);
  assert.equal((await call('/auth/me', { token })).status, 401);
  const late = jwt.sign({ id: 1, pw: 'x' }, 'test-secret:reset', { expiresIn: -1 });
  assert.equal((await reset({ token: late, new_password: 'new-password2' })).data.code, 'LINK_ENDED');
});

test('the reset email says the same in both versions, and never repeats an odd name', () => {
  const link = 'https://verta-vee.vercel.app/reset-password#a.b-c_d';
  const hello = (name) => {
    const { text, html } = resetEmail(name, link);
    const [, a] = text.match(/Hi (.*),/);
    const [, b] = html.match(/Hi (.*),<\/p>/);
    assert.equal(a, b);
    return a;
  };
  for (const [name, first] of [['Ọlámidé Bello', 'Ọlámidé'], ['  Ada   Obi', 'Ada'], ['O’Neil', 'O’Neil'], ['Anne-Marie Eze', 'Anne-Marie']]) assert.equal(hello(name), first);
  for (const name of ['<b>Ada</b>', '<script>alert(1)</script>', 'evil.com', 'https://evil.com', 'Ada&Co', '"Ada"', 'A'.repeat(150), 'A', '12345', '', null]) assert.equal(hello(name), 'there');

  const { text, html } = resetEmail('Ada', link);
  assert.ok(text.includes(link));
  assert.deepEqual(html.match(/href="[^"]*"/g), [`href="${link}"`]); // one link, and it is ours
  const plain = html.replace(/[\s\S]*<body[^>]*>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  for (const words of ['Forgot your password? No wahala.', 'then get back to planning your future.', 'This link works once and expires in 1 hour.', 'Your password is still the same.', 'The Verta team', 'Don’t just pick a course. Plan it.']) {
    assert.ok(text.includes(words) && plain.includes(words), words);
  }
});

test('salary figures stay hidden, from the course page and from Olu, until they have a source', async (t) => {
  await memory.exec(`
    ALTER TABLE courses ADD COLUMN salary_range TEXT, ADD COLUMN usd_salary_range TEXT, ADD COLUMN jamb_combination TEXT,
      ADD COLUMN olevel_requirements TEXT, ADD COLUMN career_paths TEXT, ADD COLUMN industry_verticals TEXT;
    CREATE TABLE universities (id INT, name TEXT, state TEXT, type TEXT);
    CREATE TABLE course_university (course_id INT, university_id INT, is_offered BOOLEAN, aggregate_cutoff NUMERIC, cutoff_session TEXT,
      cutoff_status TEXT, cutoff_updated_at TIMESTAMP, duration_years INT, localized_course_name TEXT);
    INSERT INTO courses (id, name, salary_range, usd_salary_range) VALUES (900, 'Law', 'NAIRA-FIGURE', 'DOLLAR-FIGURE');
    INSERT INTO universities VALUES (1, 'UNILAG', 'Lagos', 'Federal');
    INSERT INTO course_university (course_id, university_id, is_offered) VALUES (900, 1, true);
  `);
  const token = await student('JSS');
  const realFetch = globalThis.fetch;
  let sentToOlu;
  t.after(() => { globalThis.fetch = realFetch; delete process.env.SALARY_SOURCE; });
  globalThis.fetch = (url, options) => { // stands in for Gemini, and keeps what Olu was told
    if (!String(url).includes('generativelanguage')) return realFetch(url, options);
    sentToOlu = options.body;
    return Promise.resolve(Response.json({ candidates: [{ content: { parts: [{ text: 'Hello' }] } }] }));
  };
  const look = async () => {
    assert.equal((await call('/chat', { token, body: { message: 'What do lawyers earn?' } })).status, 200);
    return (await call('/courses/900')).data;
  };

  for (const empty of [undefined, '  ']) {
    if (empty) process.env.SALARY_SOURCE = empty;
    const hidden = await look();
    assert.equal(hidden.name, 'Law');
    assert.deepEqual([hidden.salary_range, hidden.usd_salary_range, hidden.salary_source], [null, null, null]);
    assert.ok(sentToOlu.includes('Course: Law') && sentToOlu.includes('You have no salary figures'));
    assert.ok(!/NAIRA-FIGURE|DOLLAR-FIGURE/.test(sentToOlu));
  }

  process.env.SALARY_SOURCE = 'Jobberman, March 2026';
  const shown = await look();
  assert.deepEqual([shown.salary_range, shown.salary_source], ['NAIRA-FIGURE', 'Jobberman, March 2026']);
  assert.ok(sentToOlu.includes('NAIRA-FIGURE') && sentToOlu.includes('from this source: Jobberman, March 2026'));
});
