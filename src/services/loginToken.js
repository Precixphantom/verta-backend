import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';

// A short mark made from the saved password. It changes whenever the password changes,
// and the password cannot be worked out from it.
export const passwordMark = (user) => createHash('sha256').update(user.password_hash).digest('hex').slice(0, 16);

// The login a phone keeps for 7 days. user needs id, email and password_hash.
export const signToken = (user) => jwt.sign(
  { id: user.id, email: user.email, pw: passwordMark(user) },
  process.env.JWT_SECRET,
  { expiresIn: '7d' }
);

// True when the password has changed since this login was made.
// Logins made before this check was added have no mark. They still work, and end by themselves within 7 days.
export const isOldLogin = (decoded, user) => decoded.pw !== undefined && decoded.pw !== passwordMark(user);
