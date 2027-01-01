import pool from '../config/db.js';
import { withSalary } from '../config/salary.js';

// GET /api/courses
// Returns every course, in alphabetical order, for the course list page.
export const getCourses = async (req, res) => {
  try {
    // Only the fields the list needs, so the reply stays small.
    const result = await pool.query(
      'SELECT id, name, primary_track, description FROM courses ORDER BY name'
    );

    res.status(200).json({ count: result.rows.length, courses: result.rows });

  } catch (error) {
    console.error('getCourses error:', error.message);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

// GET /api/courses/:id
export const getCourseById = async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      `SELECT * FROM courses WHERE id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Course not found' });
    }

    res.status(200).json(withSalary(result.rows[0]));

  } catch (error) {
    console.error('getCourseById error:', error.message);
    res.status(500).json({ message: 'Server error' });
  }
};


// GET /api/courses/:id/universities
// Optional query param: ?type=Federal | State | Private
export const getUniversitiesByCourse = async (req, res) => {
  try {
    const { id } = req.params;
    const { type } = req.query;
    
    // Only show pairs that are switched on. Hidden pairs (is_offered = FALSE) are ones we could not confirm.
    
    let query = `
      SELECT 
        u.id,
        u.name,
        u.state,
        u.type,
        u.accreditation_status,
        cu.localized_course_name,
        cu.duration_years,
        cu.aggregate_cutoff,
        cu.cutoff_session,
        cu.cutoff_source_url,
        cu.cutoff_updated_at,
        cu.cutoff_status,
        -- JAMB and post-UTME marks. Without a session they are old placeholder numbers, so they are left out.
        CASE WHEN cu.utme_session IS NOT NULL THEN cu.utme_cutoff END AS utme_cutoff,
        CASE WHEN cu.utme_session IS NOT NULL THEN cu.post_utme_cutoff::float END AS post_utme_cutoff,
        cu.utme_session,
        cu.utme_source_url,
        cu.utme_updated_at,
        cu.utme_is_general,
        -- Why a score is missing, so the app never says "not published" about a mark that is only waiting for us:
        --   waiting = we have it but nobody has approved it yet
        --   others  = the school publishes this kind of score, but we have none for this course
        --   none    = we found no score of this kind on the school's official pages
        CASE WHEN EXISTS (SELECT 1 FROM cutoff_updates w WHERE w.status = 'pending' AND w.course_university_id = cu.id AND w.aggregate_cutoff IS NOT NULL) THEN 'waiting'
             WHEN EXISTS (SELECT 1 FROM cutoff_updates w WHERE w.university_id = u.id AND w.aggregate_cutoff IS NOT NULL) THEN 'others'
             ELSE 'none' END AS aggregate_missing,
        CASE WHEN EXISTS (SELECT 1 FROM cutoff_updates w WHERE w.status = 'pending' AND w.utme_cutoff IS NOT NULL
                          AND (w.course_university_id = cu.id OR (w.category = 'utme_all' AND w.university_id = u.id))) THEN 'waiting'
             WHEN EXISTS (SELECT 1 FROM cutoff_updates w WHERE w.university_id = u.id AND w.utme_cutoff IS NOT NULL) THEN 'others'
             ELSE 'none' END AS utme_missing
      FROM universities u
      JOIN course_university cu ON u.id = cu.university_id
      WHERE cu.course_id = $1
        AND cu.is_offered = TRUE
    `;

    const params = [id];

    if (type) {
      query += ` AND u.type = $2`;
      params.push(type);
    }

    query += ` ORDER BY cu.aggregate_cutoff DESC NULLS LAST, u.name`;

    const result = await pool.query(query, params);

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'No universities found for this course' });
    }

    const universities = result.rows.map(u => ({
      ...u,
      aggregate_cutoff: u.aggregate_cutoff === null ? null : parseFloat(u.aggregate_cutoff)
    }));

    res.status(200).json({
      course_id: parseInt(id),
      filter: type || 'all',
      count: universities.length,
      universities
    });

  } catch (error) {
    console.error('getUniversitiesByCourse error:', error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};