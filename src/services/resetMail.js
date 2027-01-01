import jwt from 'jsonwebtoken';
import { passwordMark } from './loginToken.js';
import { sendMail, siteFor } from './mail.js';
import { resetEmail } from './resetEmail.js';

// The "forgot my password" link. The email itself goes out through mail.js.

// A different key from the login one, so a reset link can never be used as a login, or a login as a reset link.
const key = () => `${process.env.JWT_SECRET}:reset`;

// The link works for 1 hour. It also holds the password mark, so it stops working once the password changes.
export const resetToken = (user) => jwt.sign({ id: user.id, pw: passwordMark(user) }, key(), { expiresIn: '1h' });

// What the link says, or null when it is broken or too old.
export const readResetToken = (token) => {
  try { return jwt.verify(token, key()); } catch { return null; }
};

export async function sendResetMail(user, origin) {
  // After the # the browser keeps the code to itself, so it never lands in a server's log.
  const link = `${siteFor(origin)}/reset-password#${resetToken(user)}`;
  await sendMail('Reset', user.email, resetEmail(user.full_name, link));
}
