import pool from '../config/db.js';
import { getGroupResult } from '../services/groupTest.js';

// Reads a saved result. Taking the test lives in interestController.js.
// Scoring uses fixed rules and no AI, so the same answers always give the same result.

// GET /api/aptitude/result
// Protected by requireAuth. Lets a student who already completed the
// assessment see their result again at any time.
export const getAptitudeResult = async (req, res) => {
  try {
    const userId = req.userId;

    const userResult = await pool.query(
      `SELECT assessment_locked, science_score, commercial_score, arts_score,
              recommended_track, department
       FROM users WHERE id = $1`,
      [userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    const user = userResult.rows[0];

    if (!user.assessment_locked) {
      return res.status(404).json({ error: 'This account has not completed the assessment yet' });
    }

    // A senior who took the new test has saved group scores. Everyone else continues below,
    // so students who finished before the change keep their old result.
    const groupResult = await getGroupResult(userId, user.department);
    if (groupResult) return res.status(200).json(groupResult);

    const coursesResult = await pool.query(
      `SELECT id, name, description FROM courses WHERE primary_track = $1 ORDER BY id ASC LIMIT 3`,
      [user.recommended_track]
    );

    const matchesDepartment = user.department
      ? user.department === user.recommended_track
      : null;

    let message = `Your strongest interest area is ${user.recommended_track}.`;
    if (matchesDepartment === true) {
      message += ' This lines up with your department. Here are courses to explore.';
    } else if (matchesDepartment === false) {
      message += ` Your department is ${user.department}. Many courses connect both areas, so explore the matches below.`;
    }

    res.status(200).json({
      test: 'tracks',
      recommended_track: user.recommended_track,
      scores: {
        Science: Number(user.science_score),
        Commercial: Number(user.commercial_score),
        Arts: Number(user.arts_score),
      },
      department: user.department,
      matches_department: matchesDepartment,
      top_matches: coursesResult.rows,
      message
    });

  } catch (error) {
    console.error('getAptitudeResult error:', error.message);
    res.status(500).json({ error: 'Internal server error' });
  }
};