import * as cheerio from 'cheerio';

const PAGE_URL = 'https://unilag.edu.ng/unilag-releases-2026-2027-utme-merit-cut-off-marks/';

const parseUNILAG = async () => {
  try {
    const response = await fetch(PAGE_URL, {
      headers: { 'User-Agent': 'VertaBot/0.1 (student project, contact: afolabiprecious099@gmail.com)' }
    });

    if (!response.ok) {
      throw new Error('Page returned status ' + response.status);
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    const records = [];
    const noCutoff = [];
    const oddRows = [];
    let currentFaculty = '';

    $('table tr').each((i, tr) => {
      const cells = $(tr)
        .find('th, td')
        .map((j, cell) => $(cell).text().replace(/\s+/g, ' ').trim())
        .get();

      if (cells.length === 0) return;
      if (cells.every((cell) => cell === '')) return;

      if (cells[0].toUpperCase().startsWith('FACULTY OF')) {
        currentFaculty = cells[0];
        return;
      }

      if (cells[0] === '' || cells[0].toUpperCase() === 'PROGRAMMES') return;

      const programme = cells[0];
      const merit = cells.length > 1 ? cells[1] : '';

      if (merit.toUpperCase() === 'NIL') {
        noCutoff.push(programme);
        return;
      }

      const score = Number(merit);
      if (merit === '' || Number.isNaN(score) || score < 0 || score > 100) {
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
    console.log('Marked NIL (skipped):', noCutoff.length);
    console.log('Odd rows needing a look:', oddRows.length);
    records.slice(0, 5).forEach((record) => console.log(record));
    oddRows.forEach((row) => console.log('ODD:', row));
  } catch (error) {
    console.error('Test failed:', error.message);
  }
};

parseUNILAG();