// src/services/groupTest.js
// The new senior test. Each question belongs to one of the course groups in the
// student's own department, and the result is those groups ranked from best to lowest.
// Nothing here looks at another department, so a senior is never told to move.

import pool from '../config/db.js';

export const DEPARTMENTS = ['Science', 'Commercial', 'Arts'];

// A department uses the new test only when EVERY one of its groups has at least this many questions.
const MIN_PER_GROUP = 3;

// Reads a department's groups with their questions, in the fixed display order.
// Returns null while the department is not ready, so the caller uses the old test instead.
// Nobody has to switch a department on: loading the missing questions is enough.
export const getReadyGroups = async (department) => {
  if (!DEPARTMENTS.includes(department)) return null; // no department picked yet

  // LEFT JOIN keeps a group that has no questions, so it correctly counts as not ready.
  const { rows } = await pool.query(
    `SELECT g.id AS group_id, g.name, i.id AS item_id, i.item_text
     FROM course_groups g
     LEFT JOIN interest_item_groups l ON l.group_id = g.id
     LEFT JOIN interest_items i ON i.id = l.item_id AND i.status <> 'retired'
     WHERE g.department = $1
     ORDER BY g.display_order, i.display_order, i.id`,
    [department]
  );

  // Turn the flat rows into one entry per group. A Map remembers the order.
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.group_id)) groups.set(row.group_id, { id: row.group_id, name: row.name, items: [] });
    if (row.item_id !== null) groups.get(row.group_id).items.push({ id: row.item_id, item_text: row.item_text });
  }

  const list = [...groups.values()];
  const ready = list.length > 0 && list.every((g) => g.items.length >= MIN_PER_GROUP);
  return ready ? list : null;
};

// Takes one question from each group in turn, so students cannot see which ones belong together.
export const mixItems = (groups) => {
  const mixed = new Map(); // keyed by question id, so a question can never appear twice
  const longest = Math.max(...groups.map((g) => g.items.length));
  for (let i = 0; i < longest; i += 1) {
    for (const g of groups) {
      if (g.items[i]) mixed.set(g.items[i].id, g.items[i]);
    }
  }
  return [...mixed.values()];
};

// Scores every group and ranks them.
// Score = (average rating minus 1) divided by 4, times 100. All 1s gives 0 and all 5s gives 100.
export const rankGroups = (groups, ratings) => {
  const ratingById = new Map(ratings.map((r) => [r.item_id, r.rating]));
  return groups
    .map((g) => {
      const total = g.items.reduce((sum, item) => sum + ratingById.get(item.id), 0);
      const average = total / g.items.length;
      return { id: g.id, score: Number((((average - 1) / 4) * 100).toFixed(1)) };
    })
    // Highest first. Equal scores keep the display order, because sort never swaps equal entries.
    .sort((a, b) => b.score - a.score)
    .map((g, i) => ({ ...g, rank: i + 1 }));
};

// Locks the account and saves the scores together. Either both happen or neither does.
// Returns false if the student already finished, or changed department a moment ago.
export const saveGroupResult = async (userId, department, ranked) => {
  const db = await pool.connect(); // one connection, needed for a transaction
  try {
    await db.query('BEGIN');

    // The WHERE makes the check and the lock one step, so a double tap cannot save twice.
    // recommended_track stays empty: a senior is not recommended a department.
    const lock = await db.query(
      `UPDATE users SET assessment_locked = true
       WHERE id = $1 AND assessment_locked = false AND department = $2`,
      [userId, department]
    );
    if (lock.rowCount === 0) {
      await db.query('ROLLBACK');
      return false;
    }

    // unnest turns the three lists into rows, so every group is saved in one trip.
    await db.query(
      `INSERT INTO user_group_scores (user_id, group_id, score, rank)
       SELECT $1, * FROM unnest($2::int[], $3::numeric[], $4::int[])`,
      [userId, ranked.map((g) => g.id), ranked.map((g) => g.score), ranked.map((g) => g.rank)]
    );

    await db.query('COMMIT');
    return true;
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {}); // undo the half done work
    throw error; // the controller logs it and answers with a 500
  } finally {
    db.release(); // always give the connection back
  }
};

// Reads the saved result. Returns null if this student did not take the new test.
export const getGroupResult = async (userId, department) => {
  const { rows } = await pool.query(
    `SELECT g.id, g.name, s.score, s.rank,
            (SELECT COALESCE(json_agg(json_build_object('id', c.id, 'name', c.name, 'description', c.description)
                                      ORDER BY c.name), '[]'::json)
             FROM course_group_members m JOIN courses c ON c.id = m.course_id
             WHERE m.group_id = g.id) AS courses
     FROM user_group_scores s
     JOIN course_groups g ON g.id = s.group_id
     WHERE s.user_id = $1
     ORDER BY s.rank`,
    [userId]
  );
  if (rows.length === 0) return null;

  return {
    test: 'groups',
    department,
    groups: rows.map((g) => ({ ...g, score: Number(g.score) })), // Postgres sends decimals as text
    message: `These are the areas in ${department} to explore, starting with the ones you enjoy most.`,
    // The three fields below only stop the older result screen from breaking.
    // They are not a recommendation. Remove them once the new screen is live.
    recommended_track: department,
    matches_department: true,
    scores: {},
  };
};
