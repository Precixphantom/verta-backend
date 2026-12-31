import pool from '../config/db.js';
import {
  DEPARTMENTS, getReadyGroups, mixItems, rankGroups, saveGroupResult, getGroupResult,
} from '../services/groupTest.js';

// Students rate activities from 1 to 5. There are two tests:
//   'tracks': juniors only. Compares the three departments. Each is scored on its
//             own from 0 to 100, so the three scores do NOT have to add up to 100.
//   'groups': seniors only. Ranks the course groups inside their own department.
// A senior whose department is not complete yet waits. They never get another test,
// so their one attempt is not used up.
// The level and department always come from the account, not from the request.

const TRACKS = ['Science', 'Commercial', 'Arts'];

// PLACEHOLDER, not validated: tracks less than this many points below the
// best score count as a close call, and the student chooses. Adjust after the pilot.
const CLOSE_MARGIN = 5;

// Sent to a senior whose department does not have enough questions yet.
const notReady = (res, department) => res.status(409).json({
  code: 'DEPARTMENT_NOT_READY',
  department,
  error: `The ${department} test is not ready yet`,
});

// Both tests use the same 1 to 5 scale.
const SCALE = { min: 1, max: 5, low_label: 'Not for me', high_label: 'Love it' };

// POST /api/aptitude/department
// Body: { "department": "Science" | "Commercial" | "Arts" }
// Saves a senior's department on the account. Call it before loading the questions.
export const setDepartment = async (req, res) => {
  try {
    const { department } = req.body || {}; // an empty request has no body at all

    if (!DEPARTMENTS.includes(department)) {
      return res.status(400).json({ error: 'Department must be Science, Commercial or Arts' });
    }

    // Only a senior who has not finished can set it, so a saved result never changes department.
    const saved = await pool.query(
      `UPDATE users SET department = $1
       WHERE id = $2 AND level = 'SSS' AND assessment_locked = false`,
      [department, req.userId]
    );
    if (saved.rowCount === 0) {
      return res.status(403).json({ error: 'Only a senior student who has not finished the assessment can set a department' });
    }

    res.status(200).json({ department });

  } catch (error) {
    console.error('setDepartment error:', error.message);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// GET /api/aptitude/items
export const getInterestItems = async (req, res) => {
  try {
    const user = (await pool.query(
      'SELECT level, department FROM users WHERE id = $1', [req.userId]
    )).rows[0];
    if (!user) return res.status(404).json({ error: 'User not found' });

    const level = user.level || req.query.level; // very old accounts may have no level saved

    if (!level || !['JSS', 'SSS'].includes(level)) {
      return res.status(400).json({ error: 'Level must be JSS or SSS' });
    }

    if (level === 'SSS') {
      if (!user.department) {
        return res.status(409).json({ code: 'DEPARTMENT_NEEDED', error: 'Choose your department first' });
      }
      const groups = await getReadyGroups(user.department);
      if (!groups) return notReady(res, user.department);

      const items = mixItems(groups);
      return res.status(200).json({
        test: 'groups',
        level,
        department: user.department,
        count: items.length,
        scale: SCALE,
        sections: [{ track: user.department, items }] // same shape as the junior test
      });
    }

    const result = await pool.query(
      `SELECT id, track, item_text
       FROM interest_items
       WHERE level = $1
       ORDER BY display_order ASC, id ASC`,
      [level]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No items found for this level' });
    }

    const sections = TRACKS.map(track => ({
      track,
      items: result.rows
        .filter(r => r.track === track)
        .map(r => ({ id: r.id, item_text: r.item_text }))
    }));

    res.status(200).json({
      test: 'tracks',
      level,
      count: result.rows.length,
      scale: SCALE,
      sections
    });

  } catch (error) {
    console.error('getInterestItems error:', error.message);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// POST /api/aptitude/submit-ratings
// Body:
// {
//   "ratings": [{ "item_id": 1, "rating": 4 }, ...],
//   "chosen_track": "Science" | "Commercial" | "Arts"   juniors only, on the
//                                                        SECOND call, for a close call
// }
export const submitInterest = async (req, res) => {
  try {
    const userId = req.userId;
    const { ratings, chosen_track } = req.body || {}; // an empty request has no body at all

    // Step 1: early exit if already locked. The real guard is in Step 7.
    const userResult = await pool.query(
  'SELECT level, assessment_locked, department FROM users WHERE id = $1',
  [userId]
);

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (userResult.rows[0].assessment_locked) {
      return res.status(403).json({ error: 'This account has already completed the assessment' });
    }

    // Step 2: validate the request shape
    const level = userResult.rows[0].level || req.body?.level; // very old accounts may have no level saved
    if (!level || !['JSS', 'SSS'].includes(level)) {
      return res.status(400).json({ error: 'Level must be JSS or SSS' });
    }
    if (!Array.isArray(ratings) || ratings.length === 0) {
      return res.status(400).json({ error: 'Ratings must be a non empty array' });
    }

    const validShape = ratings.every(
      r =>
        r &&
        Number.isInteger(r.item_id) &&
        Number.isInteger(r.rating) &&
        r.rating >= 1 &&
        r.rating <= 5
    );
    if (!validShape) {
      return res.status(400).json({ error: 'Each rating needs an item_id and a whole number rating from 1 to 5' });
    }

    // Seniors finish here. Nothing below this block is for them.
    if (level === 'SSS') {
      const { department } = userResult.rows[0];
      if (!department) {
        return res.status(409).json({ code: 'DEPARTMENT_NEEDED', error: 'Choose your department first' });
      }
      const groups = await getReadyGroups(department);
      if (!groups) return notReady(res, department);

      const groupIds = new Set(groups.flatMap((g) => g.items.map((i) => i.id)));
      const ratedIds = new Set(ratings.map((r) => r.item_id));
      if (ratedIds.size !== ratings.length) {
        return res.status(400).json({ error: 'Each item can only be rated once' });
      }
      if (ratedIds.size !== groupIds.size || [...ratedIds].some((id) => !groupIds.has(id))) {
        return res.status(400).json({ error: 'Rate every item for your department' });
      }

      const saved = await saveGroupResult(userId, department, rankGroups(groups, ratings));
      if (!saved) {
        return res.status(403).json({ error: 'This account has already completed the assessment' });
      }
      // Read it back, so this answer and GET /result can never differ.
      return res.status(200).json({ tie: false, ...(await getGroupResult(userId, department)) });
    }

    // Step 3: roll call. Every item for this level answered exactly once.
    const itemsResult = await pool.query(
      'SELECT id, track FROM interest_items WHERE level = $1',
      [level]
    );

    if (itemsResult.rows.length === 0) {
      return res.status(404).json({ error: 'No items found for this level' });
    }

    const trackById = new Map(itemsResult.rows.map(r => [r.id, r.track]));
    const submittedIds = new Set(ratings.map(r => r.item_id));

    if (submittedIds.size !== ratings.length) {
      return res.status(400).json({ error: 'Each item can only be rated once' });
    }
    if (
      submittedIds.size !== trackById.size ||
      [...submittedIds].some(id => !trackById.has(id))
    ) {
      return res.status(400).json({ error: 'Rate every item for this level' });
    }

    // Step 4: score each track on its own. A rating of 1 maps to 0 and a
    // rating of 5 maps to 100, so the score does not start at 20.
    const sums = { Science: 0, Commercial: 0, Arts: 0 };
    const counts = { Science: 0, Commercial: 0, Arts: 0 };

    ratings.forEach(r => {
      const track = trackById.get(r.item_id);
      sums[track] += r.rating;
      counts[track] += 1;
    });

    const scores = {};
    TRACKS.forEach(track => {
      const n = counts[track];
      scores[track] = n > 0
        ? Number((((sums[track] - n) / (4 * n)) * 100).toFixed(1))
        : 0;
    });

    // Step 5: find the strongest track, and detect close calls
    const best = Math.max(...Object.values(scores));
    const contenders = TRACKS.filter(track => best - scores[track] < CLOSE_MARGIN);

    let finalTrack;

    if (contenders.length > 1) {
      // Close call. Ask the student to choose. Do NOT lock the account yet.
      if (!chosen_track) {
        return res.status(200).json({
          tie: true,
          tied_tracks: contenders,
          scores,
          message:
            contenders.length === 3
              ? 'Your ratings were very similar across all three areas. Choose the one you like most to finish.'
              : `Your scores for ${contenders.join(' and ')} are very close. Choose the one you like most to finish.`
        });
      }

      if (!contenders.includes(chosen_track)) {
        return res.status(400).json({ error: `chosen_track must be one of: ${contenders.join(', ')}` });
      }

      finalTrack = chosen_track;
    } else {
      finalTrack = contenders[0];
    }

    // Step 6: deterministic course lookup, same as before
    const coursesResult = await pool.query(
      `SELECT id, name, description FROM courses WHERE primary_track = $1 ORDER BY id ASC LIMIT 3`,
      [finalTrack]
    );

    // Step 7: atomic lock. Check and update in one step.
    const lockResult = await pool.query(
      `UPDATE users
       SET assessment_locked = true,
           science_score = $1,
           commercial_score = $2,
           arts_score = $3,
           recommended_track = $4
       WHERE id = $5 AND assessment_locked = false`,
      [scores.Science, scores.Commercial, scores.Arts, finalTrack, userId]
    );

    if (lockResult.rowCount === 0) {
      return res.status(403).json({ error: 'This account has already completed the assessment' });
    }

    res.status(200).json({
      tie: false,
      test: 'tracks',
      recommended_track: finalTrack,
      scores,
      department: null, // juniors have no department yet
      matches_department: null,
      top_matches: coursesResult.rows,
      message: `Your strongest interest area is ${finalTrack}.`
    });

  } catch (error) {
    console.error('submitInterest error:', error.message);
    res.status(500).json({ error: 'Internal server error' });
  }
};