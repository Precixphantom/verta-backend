import pool from '../config/db.js';

// Runs several database steps as one: everything is saved, or nothing is.
export const transaction = async (work) => {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    const answer = await work(db);
    await db.query('COMMIT');
    return answer;
  } catch (error) {
    await db.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    db.release();
  }
};

// An error whose words are meant for the person using Verta.
export const fail = (status, code, message) => Object.assign(new Error(message), { status, code, expected: true });

// Wraps a route, so an expected problem gets its own words and anything else gets a plain "Server error".
export const answer = (work) => async (req, res) => {
  try {
    const { status = 200, ...data } = await work(req);
    res.status(status).json(data);
  } catch (error) {
    if (error.expected) return res.status(error.status).json({ code: error.code, message: error.message });
    console.error(`${req.method} ${req.baseUrl}${req.route?.path ?? ''} error:`, error.message); // never what was typed
    res.status(500).json({ message: 'Server error' });
  }
};
