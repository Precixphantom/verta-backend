import jwt from 'jsonwebtoken';
import { passwordMark } from './loginToken.js';

// Sends the "forgot my password" email through a small Google Apps Script in Verta's Gmail.
// Render's free plan blocks normal email sending, but it allows this, because it is a web request.
// The script itself, and how to set it up, are in docs/RESET_EMAIL.md.
// Render > Environment needs: RESET_MAIL_URL and RESET_MAIL_SECRET.

// A link may only ever open one of our own sites. The first one is used if the request came from anywhere else.
const SITES = ['https://verta-vee.vercel.app', 'https://vertapreview.vercel.app', 'http://localhost:5173'];

// A different key from the login one, so a reset link can never be used as a login, or a login as a reset link.
const key = () => `${process.env.JWT_SECRET}:reset`;

export const mailIsReady = () => Boolean(process.env.RESET_MAIL_URL && process.env.RESET_MAIL_SECRET);

// The link works for 1 hour. It also holds the password mark, so it stops working once the password changes.
export const resetToken = (user) => jwt.sign({ id: user.id, pw: passwordMark(user) }, key(), { expiresIn: '1h' });

// What the link says, or null when it is broken or too old.
export const readResetToken = (token) => {
  try { return jwt.verify(token, key()); } catch { return null; }
};

export async function sendResetMail(user, origin) {
  const site = SITES.includes(origin) ? origin : SITES[0];
  // After the # the browser keeps the code to itself, so it never lands in a server's log.
  const link = `${site}/reset-password#${resetToken(user)}`;
  const lines = [
    'Hi,',
    'Someone asked to change the password of the Verta account that uses this email.',
    'This link works once, for 1 hour:',
    'If you did not ask for this, ignore this email. Your password has not changed.',
  ];
  const res = await fetch(process.env.RESET_MAIL_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      secret: process.env.RESET_MAIL_SECRET,
      to: user.email,
      subject: 'Change your Verta password',
      text: [lines[0], lines[1], `${lines[2]}\n${link}`, lines[3], 'Verta'].join('\n\n'),
      html: `<p>${lines[0]}</p><p>${lines[1]}</p><p>${lines[2]}</p><p><a href="${link}">Choose a new password</a></p><p>${lines[3]}</p><p>Verta</p>`,
    }),
  });
  // Apps Script answers 200 even when it fails, so read what it says. An HTML page here means it is not set to "Anyone".
  const answer = await res.json().catch(() => ({ error: 'the script did not answer in JSON' }));
  if (!answer.sent) throw new Error(`Reset email not sent: ${answer.error}`);
}
