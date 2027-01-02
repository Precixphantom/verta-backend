// Tests dates of birth, parent links, school codes, the team page and deleting an account,
// against a real Postgres that lives in memory. It never touches the live database or sends a real email.
// Run: npm test
import { after, before, beforeEach, test } from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';

process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = 'postgres://nobody@127.0.0.1:1/none'; // cannot connect, on purpose
process.env.RESET_MAIL_SECRET = 'mail-secret';

const { default: pool } = await import('../src/config/db.js');
const { default: app } = await import('../src/app.js');
const { PHASE8_SQL } = await import('../src/config/migrate_phase8.js');
const { PHASE9_SQL } = await import('../src/config/migrate_phase9.js');
const { PRIVACY_VERSIONS: [privacy_version] } = await import('../src/config/privacy.js');
const { ageFrom } = await import('../src/services/birthDate.js');
const { deleteExpired } = await import('../src/services/deleteExpired.js');

const memory = new PGlite();
const query = async (text, params) => {
  const r = await memory.query(text, params);
  return { rows: r.rows, rowCount: r.rows.length || r.affectedRows || 0 };
};
pool.query = query;
pool.connect = async () => ({ query, release() {} });

let server;
let script;
let base;
let sent = []; // every email the pretend Apps Script was asked to send
let mailWorks = true;
let visitor = 0;

before(async () => {
  await memory.exec(`
    CREATE TABLE users (id SERIAL PRIMARY KEY, full_name VARCHAR(150), email VARCHAR(150) UNIQUE, password_hash TEXT,
      level VARCHAR(10), department VARCHAR(20), assessment_locked BOOLEAN DEFAULT false, science_score DECIMAL(5,2),
      commercial_score DECIMAL(5,2), arts_score DECIMAL(5,2), recommended_track VARCHAR(20), terms_accepted_at TIMESTAMPTZ, is_reviewer BOOLEAN DEFAULT false);
    CREATE TABLE user_group_scores (user_id INT REFERENCES users(id), group_id INT, score NUMERIC(5,1), rank INT, PRIMARY KEY (user_id, group_id));
  `);
  await memory.exec(PHASE8_SQL);
  await memory.exec(PHASE8_SQL); // running it again is safe
  await memory.exec(PHASE9_SQL);
  script = http.createServer(async (req, res) => {
    let body = '';
    for await (const part of req) body += part;
    if (mailWorks) sent.push(JSON.parse(body));
    res.end(mailWorks ? '{"sent":true}' : '{"error":"Service invoked too many times"}');
  }).listen(0);
  process.env.RESET_MAIL_URL = `http://127.0.0.1:${script.address().port}`;
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => { server.close(); script.close(); });
beforeEach(async () => {
  sent = [];
  mailWorks = true;
  visitor += 1; // a new network for each test, so the limits do not mix
  await query('DELETE FROM consent_requests');
  await query('DELETE FROM parent_mail_days');
});

async function call(path, { token, body, method, origin, network = visitor } = {}) {
  const res = await fetch(base + path, {
    method: method ?? (body !== undefined ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.0.0.${network}`, ...(origin && { Origin: origin }), ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

const yearsAgo = (years, days = 0) => {
  const d = new Date(Date.now() + 60 * 60 * 1000); // today in Nigeria
  d.setUTCFullYear(d.getUTCFullYear() - years);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
let n = 0;
const signup = (change = {}) => call('/auth/signup', { body: {
  full_name: 'Ada Obi', email: `ada${n += 1}@example.com`, password: 'password123', level: 'SSS', accept_terms: true,
  date_of_birth: yearsAgo(15), privacy_version, ...change } });
const ask = (parent_email, first_name = 'Ada', more) => call('/consent/ask', { body: { first_name, parent_email }, ...more });
const linkIn = (mail) => mail.text.match(/\/parent#(\S+)/)[1];
const yes = { agree: true, parent_name: 'Ngozi Obi', relationship: 'Mother', is_adult_guardian: true, accept_privacy: true, privacy_version };
const reply = (token, body = yes) => call('/consent/answer', { body: { token, ...body } });
const count = async (table) => (await query(`SELECT COUNT(*)::int AS n FROM ${table}`)).rows[0].n;
async function teamLogin() {
  const { data } = await signup({ date_of_birth: yearsAgo(30) });
  await query('UPDATE users SET is_team = TRUE WHERE id = $1', [data.user.id]);
  return data.token;
}

test('the age is right on and around a birthday, in Nigeria', () => {
  const at = (now) => ageFrom('2009-03-10', new Date(now));
  assert.equal(at('2027-03-09T22:59:00Z'), 17);
  assert.equal(at('2027-03-09T23:00:00Z'), 18); // already 10 March in Lagos
  for (const odd of ['2009-02-30', '2009-13-01', '10/03/2009', '', null, 5, '2026-12-01', '1900-01-01']) assert.equal(ageFrom(odd, new Date('2027-01-01')), null);
});

test('18 and over sign up as normal, and one day under 18 needs a code', async () => {
  assert.equal((await signup({ date_of_birth: yearsAgo(18) })).status, 201);
  const young = await signup({ date_of_birth: yearsAgo(18, 1) });
  assert.deepEqual([young.status, young.data.code], [403, 'NEEDS_CONSENT']);
  for (const consent_code of ['ABCD-EFGH', {}, 5, ['x']]) assert.equal((await signup({ consent_code })).data.code, 'BAD_CODE');
  assert.equal((await signup({ date_of_birth: '2009-02-30' })).data.code, 'BAD_BIRTH_DATE');
  assert.equal((await signup({ date_of_birth: null })).data.code, 'BAD_BIRTH_DATE');
  assert.equal((await signup({ date_of_birth: yearsAgo(20), privacy_version: '2020-01-01' })).data.code, 'OLD_PAGE');
});

test('the old sign up page works until the switch in Render is turned on', async (t) => {
  t.after(() => { delete process.env.REQUIRE_BIRTH_DATE; });
  const old = { date_of_birth: undefined, privacy_version: undefined };
  assert.equal((await signup(old)).status, 201);
  process.env.REQUIRE_BIRTH_DATE = ' Yes ';
  const closed = await signup(old);
  assert.deepEqual([closed.status, closed.data.code], [400, 'NEEDS_BIRTH_DATE']);
  assert.equal((await signup({ date_of_birth: yearsAgo(18) })).status, 201);
});

test('a parent agrees: the code works once, and the proof is saved', async () => {
  const asked = await ask(' Mum@Example.com ', 'Ada', { origin: 'https://evil.example.com' });
  assert.equal(asked.status, 201);
  assert.deepEqual(asked.data, { message: 'Email sent' }); // the student's page gets nothing that leads to the link
  assert.equal(sent[0].to, 'mum@example.com');
  assert.ok(sent[0].text.includes('https://verta-vee.vercel.app/parent#')); // never a stranger's site
  const link = linkIn(sent[0]);
  assert.ok(sent[0].html.includes(`/parent#${link}"`));
  const saved = JSON.stringify((await query('SELECT * FROM consent_requests')).rows);
  assert.ok(!saved.includes(link)); // the database has only a fingerprint

  assert.deepEqual((await call('/consent/open', { body: { token: link } })).data, { state: 'waiting', first_name: 'Ada' });
  for (const [change, code] of [[{ parent_name: ' ' }, 'BAD_NAME'], [{ relationship: 'Friend' }, 'BAD_RELATIONSHIP'], [{ is_adult_guardian: false }, 'BOXES'],
    [{ accept_privacy: 'yes' }, 'BOXES'], [{ privacy_version: 'x' }, 'OLD_PAGE'], [{ agree: 'yes' }, 'BAD_ANSWER']]) {
    assert.equal((await reply(link, { ...yes, ...change })).data.code, code);
  }
  const { data } = await reply(link);
  assert.match(data.code, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  assert.equal(data.emailed, true);
  assert.deepEqual([sent[1].to, sent[1].text.includes(data.code), sent[1].html.includes(data.code)], ['mum@example.com', true, true]);
  assert.equal(await count('consent_requests'), 0);
  assert.equal((await reply(link)).data.code, data.code); // a second tap, same code and no second email
  assert.equal((await call('/consent/open', { body: { token: link } })).data.code, data.code);
  assert.equal(sent.length, 2);
  assert.equal((await reply(link, { agree: false })).data.code, 'LINK_ENDED'); // already answered

  const typed = data.code.toLowerCase().replace('-', ' ');
  assert.deepEqual((await call('/consent/check', { body: { code: typed } })).data, { first_name: 'Ada' });
  const made = await signup({ consent_code: typed });
  assert.equal(made.status, 201);
  assert.equal((await signup({ consent_code: data.code })).data.code, 'BAD_CODE'); // only once
  assert.equal((await call('/consent/check', { body: { code: data.code } })).status, 400);
  assert.deepEqual((await call('/consent/open', { body: { token: link } })).data, { state: 'used', first_name: 'Ada' });

  const { rows: [proof] } = await query('SELECT * FROM consents WHERE user_id = $1', [made.data.user.id]);
  assert.deepEqual([proof.parent_name, proof.parent_relationship, proof.parent_email, proof.privacy_version], ['Ngozi Obi', 'Mother', 'mum@example.com', privacy_version]);
  assert.ok(proof.created_at && proof.used_at);
  assert.ok(!JSON.stringify(proof).includes(data.code));
});

test('a failed sign up does not use up the code', async () => {
  await ask('mum2@example.com');
  const { data: { code } } = await reply(linkIn(sent[0]));
  const { data: { user } } = await signup({ date_of_birth: yearsAgo(18) });
  assert.equal((await signup({ consent_code: code, email: user.email })).status, 409);
  assert.equal((await signup({ consent_code: code, password: 'short' })).status, 400);
  assert.equal((await signup({ consent_code: code })).status, 201);
});

test('a parent refuses, or does nothing for 7 days: the details are gone', async () => {
  await ask('no@example.com');
  assert.equal((await reply(linkIn(sent[0]), { agree: false })).data.state, 'refused');
  assert.equal(await count('consent_requests'), 0);
  assert.equal((await reply(linkIn(sent[0]))).data.code, 'LINK_ENDED');

  await ask('quiet@example.com');
  await query("UPDATE consent_requests SET expires_at = NOW() - INTERVAL '1 second'");
  const link = linkIn(sent[1]);
  assert.equal((await call('/consent/open', { body: { token: link } })).data.code, 'LINK_ENDED');
  assert.equal((await reply(link)).data.code, 'LINK_ENDED'); // too late, even before the clean up runs
  assert.equal((await deleteExpired()).requests, 1);

  await ask('slow@example.com');
  const { data: { code } } = await reply(linkIn(sent[2]));
  await query("UPDATE consents SET expires_at = NOW() - INTERVAL '1 second' WHERE parent_email = 'slow@example.com'");
  assert.equal((await signup({ consent_code: code })).data.code, 'BAD_CODE');
  assert.equal((await deleteExpired()).codes, 1);
  for (const token of ['nonsense', '', null, 5, 'a'.repeat(500)]) assert.equal((await call('/consent/open', { body: { token } })).data.code, 'LINK_ENDED');
});

test('odd names and emails are refused, and never emailed', async () => {
  for (const name of ['evil.com', '<b>Ada</b>', 'https://x.co', 'Ada Obi', '', null, 'A\nB']) assert.equal((await ask('odd@example.com', name)).data.code, 'BAD_NAME');
  for (const email of ['mum', 'mum @example.com', null, { a: 1 }]) assert.equal((await ask(email)).data.code, 'BAD_EMAIL');
  assert.equal(sent.length, 0);
});

test('nobody can fill a parent’s inbox, and password resets keep their share of the emails', async (t) => {
  t.after(() => { delete process.env.PARENT_EMAILS_A_DAY; });
  for (const name of ['Ada', 'Obi', 'Ife']) assert.equal((await ask('busy@example.com', name)).status, 201);
  const fourth = await ask('busy@example.com', 'Ada', { network: 250 }); // another network changes nothing
  assert.deepEqual([fourth.status, fourth.data.code], [429, 'ALREADY_ASKED']);
  assert.equal(sent.length, 3);
  process.env.PARENT_EMAILS_A_DAY = '4';
  assert.equal((await ask('other1@example.com')).status, 201);
  const full = await ask('other2@example.com');
  assert.deepEqual([full.status, full.data.code], [503, 'MAIL_FULL']);
  assert.equal(sent.length, 4);
});

test('when the email fails, the student is told and nothing is kept', async () => {
  mailWorks = false;
  const failed = await ask('fail@example.com');
  assert.deepEqual([failed.status, failed.data.code], [503, 'MAIL_FAILED']);
  assert.equal(await count('consent_requests'), 0);
  mailWorks = true;
  await ask('fail2@example.com');
  mailWorks = false;
  const { data } = await reply(linkIn(sent[0]));
  assert.equal(data.emailed, false); // the page still shows the code
  assert.equal((await signup({ consent_code: data.code })).status, 201);
});

test('the team makes school codes, sees who agreed, and can delete for a parent', async () => {
  const student = (await signup({ date_of_birth: yearsAgo(18) })).data.token;
  for (const token of [student, undefined]) {
    for (const [path, options] of [['/team/consents'], ['/team/codes', { body: {} }], ['/team/codes/cancel', { body: {} }], ['/team/consents/1', { method: 'DELETE' }]]) {
      assert.equal((await call(path, { ...options, token })).status, token ? 403 : 401);
    }
  }
  const token = await teamLogin();
  const make = (change) => call('/team/codes', { token, body: { school: 'Queens College', count: 3, forms_signed: true, ...change } });
  for (const change of [{ school: '' }, { count: 0 }, { count: 201 }, { count: '3' }, { forms_signed: false }]) assert.equal((await make(change)).status, 400);
  const { data: { codes } } = await make();
  assert.equal(new Set(codes).size, 3);
  assert.equal((await make({ school: 'queens college', count: 1 })).data.school, 'Queens College');
  const made = await signup({ consent_code: codes[0] });
  assert.equal(made.status, 201);

  let { data } = await call('/team/consents?q=queens', { token });
  assert.equal(data.old_sign_up_open, true);
  assert.deepEqual(data.schools, [{ name: 'Queens College', codes: 4, used: 1 }]);
  assert.equal(data.consents.length, 1); // unused school codes are only counted
  assert.deepEqual([data.consents[0].student_email, data.consents[0].privacy_version], [made.data.user.email, privacy_version]);
  assert.ok(!/code_hash|link_hash|password/.test(JSON.stringify(data)));
  assert.equal((await call('/team/consents?q=%25', { token })).data.consents.length, 0); // % is only a letter here

  assert.equal((await call('/team/codes/cancel', { token, body: { school: 'Queens College' } })).data.cancelled, 3);
  assert.equal((await signup({ consent_code: codes[1] })).data.code, 'BAD_CODE');
  assert.equal((await call('/auth/me', { token: made.data.token })).status, 200); // students already in stay in

  await query('INSERT INTO user_group_scores VALUES ($1, 1, 50, 1)', [made.data.user.id]);
  assert.equal((await call(`/team/consents/${data.consents[0].id}`, { token, method: 'DELETE' })).status, 200);
  assert.equal((await call('/auth/me', { token: made.data.token })).status, 401);
  assert.equal((await call(`/team/consents/${data.consents[0].id}`, { token, method: 'DELETE' })).status, 404);
});

test('the team sees when a student used their own email as the parent’s', async () => {
  const token = await teamLogin();
  await ask('same@example.com');
  const { data: { code } } = await reply(linkIn(sent[0]));
  await signup({ consent_code: code, email: 'same@example.com' });
  assert.equal((await call('/team/consents?q=same@', { token })).data.consents[0].same_email, true);
});

test('a student deletes their account with their password, and everything goes', async () => {
  await ask('gone@example.com');
  const { data: { code } } = await reply(linkIn(sent[0]));
  const { data: { token, user } } = await signup({ consent_code: code });
  await query('INSERT INTO user_group_scores VALUES ($1, 1, 50, 1)', [user.id]);
  const remove = (password, who = token) => call('/auth/delete', { token: who, body: { password } });
  for (const wrong of ['nope', '', null, 5]) assert.deepEqual([(await remove(wrong)).status, (await remove(wrong)).data.code], [400, 'WRONG_PASSWORD']);
  assert.equal((await remove('password123')).status, 200);
  for (const [sql, value] of [['SELECT 1 FROM users WHERE id = $1', user.id], ['SELECT 1 FROM user_group_scores WHERE user_id = $1', user.id], ['SELECT 1 FROM consents WHERE parent_email = $1', 'gone@example.com']]) {
    assert.equal((await query(sql, [value])).rows.length, 0);
  }
  assert.equal((await call('/auth/me', { token })).status, 401);
  assert.equal((await signup({ email: user.email, date_of_birth: yearsAgo(18) })).status, 201); // the email is free again
  const team = await teamLogin();
  assert.equal((await remove('password123', team)).data.code, 'TEAM_ACCOUNT');
});
