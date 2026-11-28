import * as cheerio from 'cheerio';

const PAGE_URL = 'https://ui.edu.ng/news/university-ibadan-ibadan-undergraduate-admissions-unit-20262027-admission-exercise-cut-marks';

const parseUI = async () => {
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

        const seen = {};
    records.forEach((record) => {
      seen[record.programme] = (seen[record.programme] || []).concat(record);
    });
    Object.values(seen)
      .filter((list) => list.length > 1)
      .forEach((list) => console.log('SAME NAME:', list));

    console.log('Good records:', records.length);
    console.log('Odd rows needing a look:', oddRows.length);
    records.slice(0, 5).forEach((record) => console.log(record));
    oddRows.forEach((row) => console.log('ODD:', row));
  } catch (error) {
    console.error('Test failed:', error.message);
  }
};

parseUI();