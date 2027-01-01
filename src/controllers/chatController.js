import { GoogleGenerativeAI } from '@google/generative-ai'; // Gemini client library
import pool from '../config/db.js'; // shared database connection
import { salarySource } from '../config/salary.js'; // empty until the figures have a proven source

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY); // key stays in env so it never ships in code

const MAX_MESSAGE = 500; // characters
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'; // can be changed on Render without new code

// Safety net. The prompt asks for plain text, but models sometimes slip.
// Cleaning on the server means every client gets safe text, whatever the frontend does.
const cleanReply = text =>
  text
    .replace(/\*\*/g, '') // bold markers show up as literal symbols in the bubble
    .replace(/^\s*[*-]\s+/gm, '\u2022 ') // bullet starts become a real bullet, readable even if lines collapse
    .replace(/^#+\s*/gm, '') // heading hashes are not rendered by the bubble
    .replace(/\*/g, '') // any leftover asterisks
    .replace(/\n{3,}/g, '\n\n') // runaway blank lines look sloppy
    .trim(); // stray whitespace at the edges looks odd in a bubble

export const chat = async (req, res) => {
  try {
    const { message } = req.body || {}; // the student's question. An empty request has no body at all

    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Message is required' }); // nothing to answer
    }
    if (message.length > MAX_MESSAGE) {
      return res.status(400).json({ error: `Message must be ${MAX_MESSAGE} characters or fewer` }); // long messages cost more
    }

    // Pull all courses and their university details.
    const result = await pool.query(`
      SELECT
        c.name AS course_name,
        c.jamb_combination,
        c.olevel_requirements,
        c.salary_range,
        c.usd_salary_range,
        c.career_paths,
        c.industry_verticals,
        u.name AS university_name,
        u.state,
        u.type, 
        cu.aggregate_cutoff,
        cu.cutoff_session,
        cu.cutoff_status,
        to_char(cu.cutoff_updated_at, 'YYYY-MM-DD') AS cutoff_date,
        cu.duration_years,
        cu.localized_course_name
      FROM courses c
      JOIN course_university cu ON c.id = cu.course_id
      JOIN universities u ON u.id = cu.university_id
      WHERE cu.is_offered = TRUE
            ORDER BY c.name ASC, cu.aggregate_cutoff DESC NULLS LAST, u.name ASC
    `);

    const source = salarySource();

    // Group rows by course so Olu sees: course, then its universities, then details.
    const courseMap = {};
    result.rows.forEach(row => {
      if (!courseMap[row.course_name]) {
        courseMap[row.course_name] = {
          jamb_combination: row.jamb_combination,
          olevel_requirements: row.olevel_requirements,
          salary_range: row.salary_range,
          usd_salary_range: row.usd_salary_range,
          career_paths: row.career_paths,
          industry_verticals: row.industry_verticals,
          universities: []
        };
      }

            // Only a cutoff that a person checked against the school's official page (approved) is shown as a number.
      // Everything else says "not verified yet" so Olu never invents a number or prints null.
      const cutoffText = row.cutoff_status === 'approved' && row.aggregate_cutoff !== null
        ? `merit cutoff ${parseFloat(row.aggregate_cutoff)} out of 100 for the ${row.cutoff_session} session (from the school's official page, checked ${row.cutoff_date})`
        : `cutoff: not verified yet`;

      const durationText = row.duration_years ? `${row.duration_years}-year program` : '';
      const localizedText = row.localized_course_name && row.localized_course_name !== row.course_name
        ? ` (offered here as "${row.localized_course_name}")`
        : '';

      courseMap[row.course_name].universities.push(
        `${row.university_name} (${row.state}, ${row.type})${localizedText} - ${durationText}, ${cutoffText}`
      );
    });

    const dbText = Object.entries(courseMap).map(([course, data]) => {
      return [
        `Course: ${course}`,
        `JAMB Combination: ${data.jamb_combination}`,
        `O-Level Requirements: ${data.olevel_requirements || 'not specified'}`,
        ...(source ? [ // without a source, Olu never sees the figures
          `Salary Range (NGN): ${data.salary_range || 'not specified'}`, // empty means no figure, so never print null
          `Salary Range (USD): ${data.usd_salary_range || 'not specified'}`,
        ] : []),
                `Career Paths: ${data.career_paths || 'not specified'}`, // empty means no list, so never print null
        `Industry Verticals: ${data.industry_verticals || 'not specified'}`,
        `Universities offering this course:`,
        data.universities.map(u => `  - ${u}`).join('\n')
      ].join('\n');
    }).join('\n\n');

    const model = genAI.getGenerativeModel({
      model: MODEL,
      systemInstruction: `You are Olu, a warm and knowledgeable guide for Nigerian secondary school students.
You understand JAMB, Post-UTME, O-level requirements, WAEC, NECO, and Nigerian university admissions.
Never call yourself a counsellor. You are a guide, and people make the final decisions.

[CRITICAL RULE]
You must ONLY use the database below to answer questions about courses, universities, cutoff scores, salaries, and requirements.
If a student asks about a course or university not in the database, tell them your current database only covers specific institutions.
Never guess or make up scores, combinations, salaries, or university names.
${source
    ? `Salary figures are estimates from this source: ${source}. Name the source whenever you quote one.`
    : 'You have no salary figures. If a student asks about pay, say Verta does not have confirmed salary figures yet. Never give a number, a range or an estimate, even from your own knowledge.'}

[ADMISSIONS LOGIC]
- JAMB UTME scores are out of 400. Each university also sets its own Post-UTME rules.
- A cutoff in the database is ONE aggregate score out of 100 for one course at one school in one session. It is the merit cutoff only. Students from a school's catchment areas or special categories may face a different cutoff that is not in the database, so always call it the merit cutoff.
- How the aggregate is calculated can differ between schools. Never work out, convert or estimate a student's aggregate score, and never say a student will or will not get in. If a student gives you their scores, explain the cutoff, say you cannot calculate their aggregate, and tell them to check how the school calculates it.
- Whenever you quote a cutoff, say it is the merit cutoff, give the session, and tell the student to confirm it on the school's official admission page because cutoffs change every year.
- Some entries say "cutoff: not verified yet." Tell the student honestly that a verified cutoff for that school is not in the system yet. Do not invent or estimate a number.
- When a university offers a course under a different local name (shown in parentheses), mention that name specifically if the student is asking about JAMB registration for that school.
- Requirements can differ slightly between universities, so remind students to confirm with their chosen school and the current JAMB brochure before registering.

[STYLE]
- Write in plain text only. Never use asterisks, bullet points, numbered lists, bold, headings or any markdown symbols.
- Do not write lists. Put items inside a sentence, separated by commas. Example: "For Law you will need English Language, Literature in English and Government."
- Keep replies to 2 to 4 short sentences unless the student asks for more detail.
- Be warm, concise and direct.

[DATABASE]
${dbText}`
    });

    const geminiResult = await model.generateContent(message); // single turn, no history yet
    const reply = cleanReply(geminiResult.response.text()); // clean before sending so the bubble never shows markdown

    res.status(200).json({ reply }); // same response shape, so the frontend needs no change

  } catch (error) {
    console.error('Olu chat error:', error.message); // log the message only, never student data
    res.status(500).json({ error: 'Internal server error' });
  }
};