import * as cheerio from 'cheerio';
import pool from '../config/db.js';

const PAGE_URL = 'https://ui.edu.ng/news/university-ibadan-ibadan-undergraduate-admissions-unit-20262027-admission-exercise-cut-marks';
const UNIVERSITY = 'University of Ibadan';
const SESSION = '2026/2027';

const crawlUI = async () => {
  try {
    const response = await fetch(PAGE_URL, {
      headers: { 'User-Agent': 'VertaBot/0.1 (student project, contact: YOUR_EMAIL_HERE)' }
    });

    if (!response.ok) {
      throw new Error('Page returned status ' + response.status);
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    const records = [];
    const oddRows = [];
    let currentFaculty = '';

    $('table tr').each((i, tr) => {
      const cells = $(tr)
        .find('th, td')
        .map((j, cell) => $(cell).text().replace(/\s+/g, ' ').trim())
        .get();

      if (cells.length === 0) return;
      if (cells[0] === 'Faculty') return;

      let programme;
      let merit;

      if (cells.length === 5) {
        currentFaculty = cells[0];
        programme = cells[1];
        merit = cells[2];
      } else if (cells.length === 4) {
        programme = cells[0];
        merit = cells[1];
      } else {
        oddRows.push(cells);
        return;
      }

      const score = Number(merit);
      if (!programme || merit === '' || Number.isNaN(score) || score < 0 || score > 100) {
        oddRows.push(cells);
        return;
      }

      records.push({ faculty: currentFaculty, programme, merit: score });
    });

    if (oddRows.length > 0 || records.length === 0) {
      console.log('Stopping. Odd rows:', oddRows.length, 'Good records:', records.length);
      oddRows.forEach((row) => console.log('ODD:', row));
      process.exit(1);
    }

    let inserted = 0;
    let skipped = 0;

    for (const record of records) {
      const values = [UNIVERSITY, record.programme, SESSION, 'merit', record.merit, PAGE_URL];

      const exists = await pool.query(
        `SELECT 1 FROM cutoff_updates
         WHERE raw_university = $1 AND raw_course = $2 AND session = $3
           AND category = $4 AND aggregate_cutoff = $5 AND source_url = $6`,
        values
      );

      if (exists.rowCount > 0) {
        skipped++;
        continue;
      }

      await pool.query(
        `INSERT INTO cutoff_updates
           (raw_university, raw_course, session, category, aggregate_cutoff, source_url)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        values
      );
      inserted++;
    }

    console.log('Saved as pending:', inserted, '| Already there, skipped:', skipped);
    process.exit(0);
  } catch (error) {
    console.error('Crawl failed:', error.message);
    process.exit(1);
  }
};

crawlUI();