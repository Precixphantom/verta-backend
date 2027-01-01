// Reads "2011-04-09" and works out the age today in Nigeria. Returns null if it is not a real, sensible date.
export const ageFrom = (text, now = new Date()) => {
  const [, y, m, d] = (typeof text === 'string' && text.match(/^(\d{4})-(\d{2})-(\d{2})$/) || []).map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(date.getTime()) || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null; // such as 31 February
  const today = new Date(now.getTime() + 60 * 60 * 1000); // Nigeria is one hour ahead of UTC, all year
  const hadBirthday = today.getUTCMonth() + 1 > m || (today.getUTCMonth() + 1 === m && today.getUTCDate() >= d);
  const age = today.getUTCFullYear() - y - (hadBirthday ? 0 : 1);
  return age >= 5 && age <= 100 ? age : null; // outside this, it is a typing mistake
};
