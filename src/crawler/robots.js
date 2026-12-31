// src/crawler/robots.js
// A site's robots.txt says which pages robots may read. This checks one address against it.

export const isAllowed = (robotsText, path) => {
  let mine = false; // are we inside a block that applies to every robot, or to VertaBot?
  let lastWasAgent = false;
  const rules = [];
  for (const line of robotsText.split(/\r?\n/)) {
    const [, field, value] = /^\s*([a-z-]+)\s*:\s*([^#]*)/i.exec(line) || [];
    if (!field) continue;
    const name = field.toLowerCase();
    if (name === 'user-agent') {
      const applies = value.trim() === '*' || /^vertabot/i.test(value.trim());
      mine = lastWasAgent ? mine || applies : applies;
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (mine && (name === 'allow' || name === 'disallow') && value.trim()) {
      // In robots.txt a * means "anything" and a $ at the end means "the address stops here".
      const pattern = value.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$');
      if (new RegExp(`^${pattern}`).test(path)) rules.push({ allow: name === 'allow', length: value.trim().length });
    }
  }
  rules.sort((a, b) => b.length - a.length || b.allow - a.allow); // the longest rule wins
  return rules.length ? rules[0].allow : true;
};
