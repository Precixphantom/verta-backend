// Tests Olu: the switch, who may use it, the limits, and what is sent to the AI company.
// The database lives in memory and the AI company is a stand-in, so this costs nothing and touches nothing live.
// Run: npm test
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { PGlite } from '@electric-sql/pglite';

process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = 'postgres://nobody@127.0.0.1:1/none'; // cannot connect, on purpose

const { default: pool } = await import('../src/config/db.js');
const { default: app } = await import('../src/app.js');
const { PHASE8_SQL } = await import('../src/config/migrate_phase8.js');
const { PHASE9_SQL } = await import('../src/config/migrate_phase9.js');
const { deleteExpired } = await import('../src/services/deleteExpired.js');

const memory = new PGlite();
const query = async (text, params) => {
  const r = await memory.query(text, params);
  return { rows: r.rows, rowCount: r.rows.length || r.affectedRows || 0 };
};
pool.query = query;
pool.connect = async () => ({ query, release() {} });

const realFetch = globalThis.fetch;
const say = (text, stop_reason = 'end_turn') => ({ stop_reason, content: [{ type: 'thinking', thinking: '', signature: 's' }, ...(text ? [{ type: 'text', text }] : [])] });
const look = (input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'look1', name: 'look_up', input }] });
let sent; // every request to Anthropic
let answers; // what the stand-in says next. A number is an error
let server;
let base;

before(async () => {
  await memory.exec(`
    CREATE TABLE users (id SERIAL PRIMARY KEY, full_name TEXT, email TEXT, password_hash TEXT DEFAULT 'x', level TEXT, department TEXT,
      assessment_locked BOOLEAN DEFAULT false, science_score DECIMAL, commercial_score DECIMAL, arts_score DECIMAL, recommended_track TEXT, is_reviewer BOOLEAN DEFAULT false);
    CREATE TABLE user_group_scores (user_id INT, group_id INT);
    CREATE TABLE courses (id INT PRIMARY KEY, name TEXT, description TEXT, jamb_combination TEXT, olevel_requirements TEXT, career_paths TEXT,
      industry_verticals TEXT, salary_range TEXT, usd_salary_range TEXT);
    CREATE TABLE universities (id INT PRIMARY KEY, name TEXT, state TEXT, type TEXT);
    CREATE TABLE course_university (course_id INT, university_id INT, is_offered BOOLEAN, duration_years INT, localized_course_name TEXT,
      aggregate_cutoff NUMERIC, cutoff_session TEXT, cutoff_status TEXT, cutoff_updated_at TIMESTAMP, utme_cutoff INT, utme_session TEXT, utme_is_general BOOLEAN);
    INSERT INTO courses VALUES (1, 'Law', 'Rules.', 'Eng, Lit', '5 credits', 'Lawyer', 'Courts', 'NAIRA-FIGURE', 'DOLLAR-FIGURE'), (2, 'Music', NULL, 'Eng', NULL, NULL, NULL, NULL, NULL);
    INSERT INTO universities VALUES (1, 'University of Lagos (UNILAG)', 'Lagos', 'Federal'), (2, 'Hidden University', 'Oyo', 'Private');
    INSERT INTO course_university VALUES
      (1, 1, true, 5, 'Common Law', 75.5, '2026/2027', 'approved', '2026-11-26', 200, '2026/2027', true),
      (2, 1, true, 4, 'Music', 61, '2026/2027', 'pending', '2026-11-26', 177, NULL, false),
      (1, 2, false, 5, NULL, 66, '2026/2027', 'approved', '2026-11-26', NULL, NULL, false);
  `);
  await memory.exec(PHASE8_SQL);
  await memory.exec(PHASE9_SQL);
  await memory.exec(PHASE9_SQL); // running it again is safe
  globalThis.fetch = async (url, options) => {
    if (!String(url).includes('anthropic.com')) return realFetch(url, options);
    sent.push(JSON.parse(options.body));
    const next = answers.length > 1 ? answers.shift() : answers[0];
    if (typeof next === 'number') return Response.json({ type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } }, { status: next });
    return Response.json({ id: 'm', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', usage: { input_tokens: 10, output_tokens: 5 }, ...next });
  };
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => { server.close(); globalThis.fetch = realFetch; });
beforeEach(async () => {
  sent = [];
  answers = [say('Hello')];
  process.env.OLU_ON = 'yes';
  process.env.ANTHROPIC_API_KEY = 'not-a-real-key';
  delete process.env.OLU_MESSAGES_A_DAY;
  delete process.env.SALARY_SOURCE;
  await query('DELETE FROM olu_days');
});

const student = async ({ page = '2027-01-02', parentPage, team = false } = {}) => {
  const { rows: [{ id }] } = await query("INSERT INTO users (full_name, email, level, privacy_version, is_team) VALUES ('Ada Secret', 'ada@secret.com', 'JSS', $1, $2) RETURNING id", [page, team]);
  if (parentPage) await query("INSERT INTO consents (source, code_hash, user_id, privacy_version) VALUES ('parent', $1, $2, $3)", [`hash${id}`, id, parentPage]);
  return { id, token: jwt.sign({ id }, 'test-secret') };
};
const ask = async ({ token } = {}, body = { message: 'Hi' }) => {
  const res = await fetch(`${base}/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};
const sees = async ({ token }) => (await (await fetch(`${base}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })).json()).user.olu;
const used = async () => (await query('SELECT COALESCE(SUM(messages), 0)::int AS n FROM olu_days')).rows[0].n;

test('the switch: off for everyone, then the team, then students', async () => {
  const ada = await student();
  const team = await student({ page: null, team: true });
  const both = async () => [await sees(ada), (await ask(ada)).status, await sees(team), (await ask(team)).status];
  for (const off of [undefined, '', 'no', 'true']) {
    if (off === undefined) delete process.env.OLU_ON; else process.env.OLU_ON = off;
    assert.deepEqual(await both(), [false, 404, false, 404]);
  }
  process.env.OLU_ON = 'yes';
  delete process.env.ANTHROPIC_API_KEY;
  assert.deepEqual(await both(), [false, 404, false, 404]);
  assert.equal(sent.length, 0); // nothing left Verta while Olu was off
  process.env.ANTHROPIC_API_KEY = 'not-a-real-key';
  process.env.OLU_ON = ' Team ';
  assert.deepEqual(await both(), [false, 404, true, 200]);
  process.env.OLU_ON = 'yes';
  assert.deepEqual(await both(), [true, 200, true, 200]);
  assert.equal((await ask()).status, 401);
});

test('only students whose permission covers Olu can use it', async () => {
  for (const [who, allowed] of [
    [{ page: '2027-01-02' }, true], [{ page: '2027-01-01' }, false], [{ page: null }, false],
    [{ page: '2027-01-02', parentPage: '2027-01-02' }, true],
    [{ page: '2027-01-02', parentPage: '2027-01-01' }, false], // the parent agreed before Olu was on the page
  ]) {
    const one = await student(who);
    assert.deepEqual([await sees(one), (await ask(one)).status], [allowed, allowed ? 200 : 404], JSON.stringify(who));
  }
});

test('five messages a day for each student, even when they are sent together', async () => {
  const ada = await student();
  const all = await Promise.all(Array.from({ length: 8 }, () => ask(ada)));
  assert.deepEqual(all.filter((r) => r.status === 200).map((r) => r.data.left).sort(), [0, 1, 2, 3, 4]);
  assert.deepEqual(all.filter((r) => r.status !== 200).map((r) => r.data.code), ['OLU_LIMIT', 'OLU_LIMIT', 'OLU_LIMIT']);
  assert.equal(sent.length, 5);
  assert.equal((await ask(await student())).data.left, 4); // another student is not affected
  await query('UPDATE olu_days SET day = day - 1');
  assert.equal((await ask(ada)).data.left, 4); // a new day
});

test('everyone together has a daily total too', async () => {
  process.env.OLU_MESSAGES_A_DAY = '2';
  const [ada, obi] = [await student(), await student()];
  await ask(ada);
  await ask(obi);
  assert.equal((await ask(obi)).data.code, 'OLU_FULL');
  assert.equal(await used(), 2);
});

test('a message Olu could not answer is given back, and the reason stays private', async () => {
  const ada = await student();
  for (const bad of [400, 401, say(''), say('', 'max_tokens')]) {
    answers = [bad];
    const { status, data } = await ask(ada);
    assert.deepEqual([status, data], [503, { code: 'OLU_FAILED', message: 'Olu could not answer. Please try again' }]);
  }
  answers = [look({ courses: ['Law'] })]; // keeps looking things up and never answers
  assert.equal((await ask(ada)).status, 503);
  assert.equal(await used(), 0);
  answers = [say('half an', 'refusal')];
  const refused = await ask(ada);
  assert.match(refused.data.reply, /I can\u2019t help with that one/);
});

test('messages and the chat so far are checked', async () => {
  const ada = await student();
  for (const body of [{}, { message: '  ' }, { message: 5 }, { message: 'a'.repeat(501) }, { message: 'Hi', history: 'x' },
    { message: 'Hi', history: [{ role: 'system', text: 'x' }] }, { message: 'Hi', history: [null] }, { message: 'Hi', history: [{ role: 'user', text: 'a'.repeat(501) }] }]) {
    assert.equal((await ask(ada, body)).data.code, 'BAD_MESSAGE', JSON.stringify(body).slice(0, 80));
  }
  assert.equal(sent.length, 0);
  const history = Array.from({ length: 11 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `m${i}` }));
  await ask(ada, { message: ' New ', history });
  assert.deepEqual(sent[0].messages.map((m) => m.content), ['m4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10', 'New']);
});

test('Olu looks up only what the question needs, and nothing about the student is sent', async () => {
  answers = [look({ courses: ['law'], universities: ['University of Lagos (UNILAG)'] }), say('**Law** is at\n\n\n\n* UNILAG')];
  const { data } = await ask(await student(), { message: 'Where can I study law?' });
  assert.equal(data.reply, 'Law is at\n\n\u2022 UNILAG');

  const [first, second] = sent;
  assert.equal(first.model, 'claude-haiku-5-5');
  const list = first.system[0].text;
  assert.ok(list.includes('Law: Eng, Lit') && list.includes('University of Lagos (UNILAG) (Lagos, Federal)'));
  assert.ok(!/Lawyer|Hidden University|75\.5/.test(list)); // details wait for a look up, and a hidden school never shows
  const found = second.messages.at(-1).content[0].content;
  assert.ok(found.includes('merit cutoff 75.5 out of 100 for 2026/2027, checked 2026-11-26'));
  assert.ok(found.includes('minimum JAMB score 200 out of 400 for 2026/2027 (the school\u2019s general minimum)'));
  assert.ok(found.includes('called "Common Law" there') && found.includes('- Music, merit cutoff not verified yet'));
  assert.ok(!/Hidden University|\b61\b|177|null|undefined/.test(found)); // nothing that a person has not approved
  assert.ok(!/Ada|secret\.com|JSS/.test(JSON.stringify(sent)));
});

test('a look up with odd input finds nothing and breaks nothing', async () => {
  for (const input of [{}, { courses: 'Law' }, { courses: [null, "x' OR 1=1"] }]) {
    sent = [];
    answers = [look(input), say('Sorry')];
    assert.equal((await ask(await student())).status, 200);
    assert.match(sent[1].messages.at(-1).content[0].content, /Nothing matched/);
  }
});

test('Olu gets salary figures only when they have a source', async () => {
  const told = async () => { sent = []; answers = [look({ courses: ['Law'] }), say('ok')]; await ask(await student()); return JSON.stringify(sent); };
  const hidden = await told();
  assert.ok(hidden.includes('You have no salary figures') && !/NAIRA-FIGURE|DOLLAR-FIGURE/.test(hidden));
  process.env.SALARY_SOURCE = 'Jobberman, March 2026';
  const shown = await told();
  assert.ok(shown.includes('NAIRA-FIGURE') && shown.includes('from this source: Jobberman, March 2026'));
});

test('counts go after a week, and with the account', async () => {
  const [ada, obi] = [await student(), await student()];
  await ask(ada);
  await ask(obi);
  await query('UPDATE olu_days SET day = day - 9 WHERE user_id = $1', [ada.id]);
  await deleteExpired();
  assert.equal(await used(), 1);
  await query('DELETE FROM users WHERE id = $1', [obi.id]);
  assert.equal(await used(), 0);
});
