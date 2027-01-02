import pool from '../config/db.js';
import { salarySource } from '../config/salary.js';

// What Olu may know. The short list goes with every message. The details of a course or a university
// are only looked up when a question needs them, which keeps each message cheap.
export const shortList = async () => {
  const [courses, universities] = await Promise.all([
    pool.query('SELECT name, jamb_combination FROM courses ORDER BY name'),
    pool.query(`SELECT name, state, type FROM universities u
                WHERE EXISTS (SELECT 1 FROM course_university cu WHERE cu.university_id = u.id AND cu.is_offered) ORDER BY name`),
  ]);
  return [
    'COURSES, each with its JAMB subjects:',
    ...courses.rows.map((c) => `${c.name}: ${c.jamb_combination || 'not in Verta yet'}`),
    '',
    'UNIVERSITIES:',
    ...universities.rows.map((u) => `${u.name} (${u.state}, ${u.type})`),
  ].join('\n');
};

// Only marks that a person checked on the school's official page are shown as numbers.
const marks = (r) => [
  r.cutoff_status === 'approved' && r.aggregate_cutoff !== null
    ? `merit cutoff ${Number(r.aggregate_cutoff)} out of 100 for ${r.cutoff_session}, checked ${r.cutoff_date}`
    : 'merit cutoff not verified yet',
  r.utme_session !== null && r.utme_cutoff !== null
    && `minimum JAMB score ${r.utme_cutoff} out of 400 for ${r.utme_session}${r.utme_is_general ? ' (the school\u2019s general minimum)' : ''}`,
].filter(Boolean).join(', ');

const LINKS = `
  SELECT c.name AS course, u.name AS university, u.state, u.type, cu.duration_years, cu.localized_course_name,
         cu.aggregate_cutoff, cu.cutoff_session, cu.cutoff_status, to_char(cu.cutoff_updated_at, 'YYYY-MM-DD') AS cutoff_date,
         cu.utme_cutoff, cu.utme_session, cu.utme_is_general
  FROM course_university cu JOIN courses c ON c.id = cu.course_id JOIN universities u ON u.id = cu.university_id
  WHERE cu.is_offered`;

const names = (value, most) => (Array.isArray(value) ? value : []).filter((v) => typeof v === 'string').slice(0, most).map((v) => v.trim().toLowerCase());

// The answer to Olu's "look_up" tool: details for up to 4 courses and 2 universities, by their names in the short list.
export const lookUp = async ({ courses, universities } = {}) => {
  const wanted = names(courses, 4);
  const schools = names(universities, 2);
  const source = salarySource();
  const [details, ofCourses, ofSchools] = await Promise.all([
    pool.query('SELECT * FROM courses WHERE LOWER(name) = ANY($1) ORDER BY name', [wanted]),
    pool.query(`${LINKS} AND LOWER(c.name) = ANY($1) ORDER BY c.name, u.name`, [wanted]),
    pool.query(`${LINKS} AND LOWER(u.name) = ANY($1) ORDER BY u.name, c.name`, [schools]),
  ]);
  const local = (r) => (r.localized_course_name && r.localized_course_name.toLowerCase() !== r.course.toLowerCase() ? `, called "${r.localized_course_name}" there` : '');
  const parts = details.rows.map((c) => [
    `COURSE: ${c.name}`,
    `About: ${c.description || 'not in Verta yet'}`,
    `JAMB subjects: ${c.jamb_combination || 'not in Verta yet'}`,
    `O level: ${c.olevel_requirements || 'not in Verta yet'}`,
    `Careers: ${c.career_paths || 'not in Verta yet'}`,
    `Industries: ${c.industry_verticals || 'not in Verta yet'}`,
    ...(source ? [`Salary in naira: ${c.salary_range || 'not in Verta yet'}`, `Salary in dollars: ${c.usd_salary_range || 'not in Verta yet'}`] : []),
    'Offered at:',
    ...ofCourses.rows.filter((r) => r.course === c.name)
      .map((r) => `- ${r.university} (${r.state}, ${r.type})${r.duration_years ? `, ${r.duration_years} years` : ''}${local(r)}, ${marks(r)}`),
  ].join('\n'));
  for (const school of new Set(ofSchools.rows.map((r) => r.university))) {
    parts.push([`UNIVERSITY: ${school}. Courses in Verta:`,
      ...ofSchools.rows.filter((r) => r.university === school).map((r) => `- ${r.course}${local(r)}, ${marks(r)}`)].join('\n'));
  }
  return parts.join('\n\n') || 'Nothing matched. Use the exact names from the lists.';
};
