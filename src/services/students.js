// Deletes a student and everything saved about them, including the parent's details and permission.
// db must be inside a transaction. The rule about team accounts stops someone locking the team out by mistake.
export const deleteStudent = async (db, userId) => {
  const { rows } = await db.query('SELECT is_team, is_reviewer FROM users WHERE id = $1 FOR UPDATE', [userId]);
  if (!rows[0] || rows[0].is_team || rows[0].is_reviewer) return false;
  await db.query('DELETE FROM user_group_scores WHERE user_id = $1', [userId]);
  await db.query('DELETE FROM consents WHERE user_id = $1', [userId]);
  await db.query('DELETE FROM users WHERE id = $1', [userId]);
  return true;
};
