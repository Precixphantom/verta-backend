// src/crawler/matchCourse.js
// Finds which Verta course a school's course name means. It only links names it is sure about.
// Anything else stays unlinked, and the reviewer picks the course on the review page.

// Other names schools use, written the way clean() below leaves them.
const ALIASES = {
  accountancy: 'accounting',
  'agric economics': 'agricultural economics',
  'b agric economics': 'agricultural economics',
  'agricultural and bioresources engineering': 'agricultural engineering',
  'business admin': 'business administration',
  'human anatomy': 'anatomy',
  'human physiology': 'physiology',
  'agric engineering': 'agricultural engineering',
  'agricultural and bio resources engineering': 'agricultural engineering',
  'b mls': 'medical laboratory science',
  'medical and laboratory science': 'medical laboratory science',
  'llb bachelor of law': 'law',
  'quantity survey': 'quantity surveying',
  'blis library and information science': 'library and information science',
  'library archival and information studies': 'library and information science',
  'radiography and radiation science': 'radiography',
  'surveying and geoformatics engineering': 'surveying and geoinformatics',
  'mech engineering': 'mechanical engineering',
  'elect elect engineering': 'electrical and electronics engineering',
  'electrical electronics': 'electrical and electronics engineering',
  'chemistry pure': 'chemistry',
  'history and int studies': 'history and international relations',
  'history and intl studies': 'history and international relations',
  'biology edu': 'education and biology',
  'education biology': 'education and biology',
  'mathematics edu': 'education and mathematics',
  'education mathematics': 'education and mathematics',
  'english education': 'education and english language',
  'education english': 'education and english language',
  english: 'english language',
  'english and literary studies': 'english language',
  'electrical electronics engineering': 'electrical and electronics engineering',
  'electrical electronic engineering': 'electrical and electronics engineering',
  'electrical and electronic engineering': 'electrical and electronics engineering',
  'history and international studies': 'history and international relations',
  'human nutrition and dietetics': 'nutrition and dietetics',
  nursing: 'nursing science',
  'nursing sciences': 'nursing science',
  'education and english': 'education and english language',
  'theatre and media arts': 'theatre arts',
  'medicine and surgery mbbs': 'medicine and surgery',
  mbbs: 'medicine and surgery',
  'library and information studies': 'library and information science',
};

// "B.Sc.(Ed) Biology" becomes "education and biology", and "MEDICINE & SURGERY" becomes "medicine and surgery".
export const clean = (name) => {
  const text = String(name)
    .replace(/^\s*B\.?\s?(?:Sc|A)\.?\s*\(\s*Ed\.?\s*\)\s*/i, 'education and ')
    .replace(/^\s*(?:B\.?\s?(?:Sc|A|Eng|Tech|Pharm|N\.?Sc|MLS)|LL\.?B)\.\s*/i, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return ALIASES[text] || text;
};

// pairs: this university's rows from course_university, each { id, course, local }.
// Returns a function that gives the pair's id, or null when it is not sure.
export const matcher = (pairs, names) => {
  const byName = new Map();
  for (const pair of pairs) {
    for (const key of new Set([clean(pair.course), clean(pair.local || pair.course)])) {
      byName.set(key, byName.has(key) && byName.get(key) !== pair.id ? null : pair.id); // two courses, one name: not sure
    }
  }
  const times = new Map(); // the same name twice on one page could mean two different programmes
  for (const name of names) times.set(clean(name), (times.get(clean(name)) || 0) + 1);
  return (name) => (times.get(clean(name)) > 1 ? null : byName.get(clean(name)) ?? null);
};
