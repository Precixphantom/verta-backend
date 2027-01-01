// Small checks for things people type.

// Turns an email into one standard form: no outer spaces, all lowercase.
export const cleanEmail = (email) => String(email).trim().toLowerCase();

// Hidden characters, such as a null or a line break. The database refuses some of them.
export const hasHidden = (text) => /\p{Cc}/u.test(text);

// The same check as the sign up page: something@something.something, with no spaces.
export const isEmail = (address) => !hasHidden(address) && /^\S+@\S+\.\S+$/.test(address);

// A name or a school: not empty, no hidden characters, and it fits the database column. Returns null if it is not fine.
export const cleanLine = (text) => {
  const line = typeof text === 'string' ? text.trim() : '';
  return line && line.length <= 150 && !hasHidden(line) ? line : null;
};
