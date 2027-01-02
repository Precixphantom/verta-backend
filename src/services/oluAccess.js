import pool from '../config/db.js';
import { MESSAGES_A_DAY, mayUseOlu, totalADay } from '../config/olu.js';

const TODAY = "(NOW() AT TIME ZONE 'Africa/Lagos')::date"; // the count starts again at midnight in Nigeria

// A permission from a parent or school decides first. The date on it is the Privacy page they agreed to.
export const canUseOlu = async (userId) => {
  const { rows } = await pool.query(
    `SELECT u.is_team, COALESCE(c.privacy_version, u.privacy_version) AS "agreedTo"
     FROM users u LEFT JOIN consents c ON c.user_id = u.id WHERE u.id = $1`, [userId]);
  return Boolean(rows[0]) && mayUseOlu(rows[0]);
};

// True when everyone together has used today's messages.
export const everyoneIsDone = async () => {
  const { rows } = await pool.query(`SELECT COALESCE(SUM(messages), 0)::int AS used FROM olu_days WHERE day = ${TODAY}`);
  return rows[0].used >= totalADay();
};

// Counts one message and returns how many are left, or null if this student has none left.
// It is one step in the database, so several messages sent at the same moment cannot pass the limit.
export const countMessage = async (userId) => {
  const { rows } = await pool.query(
    `INSERT INTO olu_days (user_id, day, messages) VALUES ($1, ${TODAY}, 1)
     ON CONFLICT (user_id, day) DO UPDATE SET messages = olu_days.messages + 1 WHERE olu_days.messages < $2
     RETURNING messages`, [userId, MESSAGES_A_DAY]);
  return rows[0] ? MESSAGES_A_DAY - rows[0].messages : null;
};

// Gives a message back when Olu could not answer.
export const giveBack = (userId) => pool.query(
  `UPDATE olu_days SET messages = messages - 1 WHERE user_id = $1 AND day = ${TODAY} AND messages > 0`, [userId]);
