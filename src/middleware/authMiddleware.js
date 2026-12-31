import jwt from 'jsonwebtoken';
import pool from '../config/db.js';

// Protects any route that needs to know who's logged in.
// Expects: Authorization: Bearer <token>
export const requireAuth = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'No token provided' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.userId = decoded.id;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
};

// Protects the review page. Runs after requireAuth.
// The database is asked every time, so taking the right away works at once.
export const requireReviewer = async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT email, is_reviewer FROM users WHERE id = $1', [req.userId]);
    if (!rows[0]?.is_reviewer) {
      return res.status(403).json({ code: 'NOT_A_REVIEWER', error: 'This page is only for the Verta review team' });
    }
    req.reviewer = rows[0].email; // saved with every decision
    next();
  } catch (error) {
    console.error('requireReviewer error:', error.message);
    res.status(500).json({ error: 'Internal server error' });
  }
};
