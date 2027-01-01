import { createHmac, randomBytes, randomInt } from 'node:crypto';

// No look-alike letters or numbers (0 and O, 1, I and L), so a code is easy to read out or copy by hand.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const pretty = (letters) => `${letters.slice(0, 4)}-${letters.slice(4)}`;

// The database only keeps fingerprints. Without JWT_SECRET nobody can turn one back into a link or a code.
const mark = (kind, text) => createHmac('sha256', `${process.env.JWT_SECRET}:${kind}`).update(text).digest('hex');

// The private part of a parent's link. 32 random bytes, so nobody can guess one.
export const newLinkToken = () => randomBytes(32).toString('base64url');
export const linkHash = (token) => mark('parent-link', token);

// A parent's code is worked out from their link, so opening the link again can show it again without saving it anywhere.
export const codeForLink = (token) => {
  const bytes = createHmac('sha256', `${process.env.JWT_SECRET}:parent-code`).update(token).digest();
  return pretty(Array.from(bytes.subarray(0, 8), (b) => LETTERS[b % LETTERS.length]).join(''));
};
export const newSchoolCode = () => pretty(Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join(''));

// Spaces, small letters and a missing dash are all fine.
export const codeHash = (typed) => mark('code', String(typed).toUpperCase().replace(/[^A-Z0-9]/g, ''));
