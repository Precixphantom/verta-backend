import pool from '../config/db.js';
import { canApproveTogether } from '../crawler/sources.js';

// The review page. The crawler saves every mark as pending, and a reviewer checks it against the
// school's own page. Only an approved mark is copied to course_university, which is what students see.

const STATUSES = ['pending', 'approved', 'rejected'];

const fail = (status, error) => Object.assign(new Error(error), { status });

// Runs the work as one unit: everything is saved, or nothing is.
const change = (work) => async (req, res) => {
  let db;
  try {
    db = await pool.connect();
    await db.query('BEGIN');
    // FOR UPDATE makes a second reviewer wait, so two people cannot decide on one mark together.
    const update = (await db.query('SELECT * FROM cutoff_updates WHERE id = $1 FOR UPDATE', [req.params.id])).rows[0];
    if (!update) throw fail(404, 'This mark no longer exists');
    const answer = await work(db, update, req);
    await db.query('COMMIT');
    res.status(200).json(answer);
  } catch (error) {
    if (db) await db.query('ROLLBACK').catch(() => {});
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('review error:', error.message);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    if (db) db.release();
  }
};

// GET /api/review/cutoffs?status=pending
// The marks, how many wait at each status, and the crawler's latest visit to each source.
export const getCutoffs = async (req, res) => {
  try {
    const status = req.query.status || 'pending';
    if (!STATUSES.includes(status)) return res.status(400).json({ error: `status must be one of: ${STATUSES.join(', ')}` });

    const marks = await pool.query(
      `SELECT up.id, up.raw_university AS university, up.university_id, up.raw_course, up.session, up.category, up.source_url,
              up.aggregate_cutoff::float AS aggregate_cutoff, up.utme_cutoff, up.post_utme_cutoff::float AS post_utme_cutoff,
              up.found_at, up.reviewed_by, up.reviewed_at, up.course_university_id, c.name AS course,
              -- what students see today, so the reviewer can compare
              CASE WHEN up.aggregate_cutoff IS NOT NULL
                   THEN CASE WHEN cu.cutoff_status = 'approved' THEN cu.aggregate_cutoff::float END
                   ELSE CASE WHEN cu.utme_session IS NOT NULL THEN cu.utme_cutoff::float END END AS live_mark
       FROM cutoff_updates up
       LEFT JOIN course_university cu ON cu.id = up.course_university_id
       LEFT JOIN courses c ON c.id = cu.course_id
       WHERE up.status = $1
       -- ready ones first; after that, the order of the school's own page
       ORDER BY up.raw_university, (up.course_university_id IS NULL AND up.category IS DISTINCT FROM 'utme_all'), up.id`,
      [status]);
    const counts = await pool.query('SELECT status, COUNT(*)::int AS n FROM cutoff_updates GROUP BY status');
    const runs = await pool.query(
      'SELECT DISTINCT ON (source) source, ok, found, added, message, finished_at FROM crawl_runs ORDER BY source, finished_at DESC, id DESC');

    res.status(200).json({
      status,
      counts: Object.fromEntries(STATUSES.map((s) => [s, counts.rows.find((r) => r.status === s)?.n || 0])),
      marks: marks.rows.map((m) => ({ ...m, together: canApproveTogether(m.source_url) })), // may use "Approve all"
      runs: runs.rows,
    });
  } catch (error) {
    console.error('getCutoffs error:', error.message);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// GET /api/review/universities/:id/courses
// The Verta courses this university offers, for a mark the crawler could not match by itself.
export const getReviewCourses = async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT cu.id AS course_university_id, c.name
       FROM course_university cu JOIN courses c ON c.id = cu.course_id
       WHERE cu.university_id = $1 AND cu.is_offered = TRUE ORDER BY c.name`, [req.params.id]);
    res.status(200).json({ courses: rows });
  } catch (error) {
    console.error('getReviewCourses error:', error.message);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Copies one pending mark to where students see it. picked is the course a reviewer chose by hand, if any.
// Every check comes before the first save, so a refusal never leaves half a change behind.
const approve = async (db, up, reviewer, picked) => {
  if (up.status !== 'pending') throw fail(409, `This mark is already ${up.status}`);
  let pairId = up.course_university_id;

  if (up.category === 'utme_all') {
    // One minimum for the whole school. It never replaces a mark that belongs to one course, and it
    // skips a course whose own mark is still waiting, so Law never shows the school's lower number.
    await db.query(
      `UPDATE course_university
       SET utme_cutoff = $2, post_utme_cutoff = NULL, utme_session = $3, utme_source_url = $4,
           utme_updated_at = NOW(), utme_is_general = TRUE
       WHERE university_id = $1
         AND id NOT IN (SELECT course_university_id FROM cutoff_updates
                        WHERE status = 'pending' AND category = 'utme' AND session = $3 AND course_university_id IS NOT NULL)
         AND (utme_session IS NULL OR utme_session < $3 OR (utme_is_general AND utme_session = $3))`,
      [up.university_id, up.utme_cutoff, up.session, up.source_url]);
  } else {
    if (picked !== undefined) {
      if (!Number.isInteger(picked)) throw fail(400, 'course_university_id must be a whole number');
      pairId = picked;
    }
    if (!pairId) throw fail(400, 'Pick the Verta course for this mark first');
    const pair = (await db.query('SELECT * FROM course_university WHERE id = $1 FOR UPDATE', [pairId])).rows[0];
    if (!pair || (up.university_id && pair.university_id !== up.university_id)) throw fail(400, 'That course is not at this university');

    const isMerit = up.aggregate_cutoff !== null;
    const liveSession = isMerit ? (pair.cutoff_status === 'approved' ? pair.cutoff_session : null) : pair.utme_session;
    if (liveSession && liveSession > up.session) throw fail(409, `Students already see a newer mark, for ${liveSession}`);

    if (isMerit) {
      await db.query(
        `UPDATE course_university SET aggregate_cutoff = $2, cutoff_session = $3, cutoff_source_url = $4,
                cutoff_status = 'approved', cutoff_updated_at = NOW() WHERE id = $1`,
        [pairId, up.aggregate_cutoff, up.session, up.source_url]);
    } else {
      await db.query(
        `UPDATE course_university SET utme_cutoff = $2, post_utme_cutoff = $3, utme_session = $4, utme_source_url = $5,
                utme_updated_at = NOW(), utme_is_general = FALSE WHERE id = $1`,
        [pairId, up.utme_cutoff, up.post_utme_cutoff, up.session, up.source_url]);
    }
  }

  await db.query(
    `UPDATE cutoff_updates SET status = 'approved', course_university_id = $2, reviewed_by = $3, reviewed_at = NOW() WHERE id = $1`,
    [up.id, pairId, reviewer.slice(0, 100)]);
  return { id: up.id, status: 'approved' };
};

// POST /api/review/cutoffs/:id/approve
export const approveCutoff = change((db, up, req) => approve(db, up, req.reviewer, req.body?.course_university_id));

// POST /api/review/approve-all
// Body: { "ids": [1, 2, 3] }, the marks the reviewer had on the screen, all from one school. Sending the
// ids means a mark that arrived a moment ago is never approved unseen.
// Typed marks, marks with no course and courses with two different marks are left for one by one.
export const approveAll = async (req, res) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 || !ids.every((id) => Number.isInteger(id) && id > 0 && id < 2 ** 31)) {
    return res.status(400).json({ error: 'ids must be a list of 1 to 500 marks' });
  }
  let db;
  try {
    db = await pool.connect();
    await db.query('BEGIN');
    const { rows } = await db.query(
      `SELECT * FROM cutoff_updates WHERE id = ANY($1::int[]) AND status = 'pending' ORDER BY id FOR UPDATE`, [ids]);
    if (new Set(rows.map((r) => r.raw_university)).size > 1) throw fail(400, 'Approve one school at a time');

    const place = (r) => `${r.category}:${r.course_university_id}:${r.session}`;
    const times = new Map();
    for (const r of rows) times.set(place(r), (times.get(place(r)) || 0) + 1);
    const approved = [];
    for (const up of rows) {
      if (!canApproveTogether(up.source_url) || (!up.course_university_id && up.category !== 'utme_all') || times.get(place(up)) > 1) continue;
      try {
        await approve(db, up, req.reviewer);
        approved.push(up.id);
      } catch (error) {
        if (!error.status) throw error; // a real fault cancels everything. A refusal only leaves that mark waiting
      }
    }
    await db.query('COMMIT');
    res.status(200).json({ approved, left: ids.length - approved.length });
  } catch (error) {
    if (db) await db.query('ROLLBACK').catch(() => {});
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('approveAll error:', error.message);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    if (db) db.release();
  }
};

// POST /api/review/cutoffs/:id/reject
export const rejectCutoff = change(async (db, up, req) => {
  if (up.status !== 'pending') throw fail(409, `This mark is already ${up.status}`);
  await db.query(`UPDATE cutoff_updates SET status = 'rejected', reviewed_by = $2, reviewed_at = NOW() WHERE id = $1`,
    [up.id, req.reviewer.slice(0, 100)]);
  return { id: up.id, status: 'rejected' };
});

// POST /api/review/cutoffs/:id/undo
// Puts a decision back to pending. An approved mark also comes off the app straight away,
// but only if students are still seeing this mark and not a later one.
export const undoCutoff = change(async (db, up) => {
  if (up.status === 'pending') throw fail(409, 'This mark is already pending');
  if (up.status === 'approved' && up.aggregate_cutoff !== null) {
    await db.query(
      `UPDATE course_university SET aggregate_cutoff = NULL, cutoff_session = NULL, cutoff_source_url = NULL,
              cutoff_status = 'unverified', cutoff_updated_at = NULL
       WHERE id = $1 AND aggregate_cutoff = $2 AND cutoff_session = $3`,
      [up.course_university_id, up.aggregate_cutoff, up.session]);
  } else if (up.status === 'approved') {
    const general = up.category === 'utme_all';
    await db.query(
      `UPDATE course_university SET utme_cutoff = NULL, post_utme_cutoff = NULL, utme_session = NULL, utme_source_url = NULL,
              utme_updated_at = NULL, utme_is_general = FALSE
       WHERE ${general ? 'university_id' : 'id'} = $1 AND utme_is_general = $2 AND utme_cutoff = $3 AND utme_session = $4`,
      [general ? up.university_id : up.course_university_id, general, up.utme_cutoff, up.session]);
  }
  await db.query(`UPDATE cutoff_updates SET status = 'pending', reviewed_by = NULL, reviewed_at = NULL WHERE id = $1`, [up.id]);
  return { id: up.id, status: 'pending' };
});
