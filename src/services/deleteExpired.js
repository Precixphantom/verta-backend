import pool from '../config/db.js';

// Keeps the promise on the Privacy page: details go when nobody agreed in 7 days,
// and a parent's permission goes when its code was not used in 30 days.
// It runs while the server is awake, and once a day from GitHub (.github/workflows/delete-expired.yml).
export const deleteExpired = async () => {
  const requests = await pool.query('DELETE FROM consent_requests WHERE expires_at <= NOW()');
  const codes = await pool.query('DELETE FROM consents WHERE user_id IS NULL AND expires_at <= NOW()');
  await pool.query("DELETE FROM parent_mail_days WHERE day < CURRENT_DATE - 30");
  await pool.query('DELETE FROM olu_days WHERE day < CURRENT_DATE - 7'); // how many messages each student sent to Olu
  return { requests: requests.rowCount, codes: codes.rowCount };
};
