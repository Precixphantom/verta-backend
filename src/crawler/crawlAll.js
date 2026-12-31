// src/crawler/crawlAll.js
// Reads every source in sources.js, one after the other. GitHub runs this on a schedule.
//
// PRACTICE (needs no database, saves nothing): node src/crawler/crawlAll.js --practice
// REAL:                                         node src/crawler/crawlAll.js

import pool from '../config/db.js';
import { crawlSource, readSource } from './crawl.js';
import { SOURCES } from './sources.js';

const practice = process.argv.includes('--practice');
let failed = 0;

for (const source of SOURCES) {
  if (practice) {
    try {
      const marks = await readSource(source);
      console.log(`${source.key}: ${marks.length} marks, for example`, marks.slice(0, 3));
    } catch (error) {
      failed += 1;
      console.error(`${source.key}: FAILED. ${error.message}`);
    }
  } else {
    const run = await crawlSource(source);
    if (!run.ok) failed += 1;
    console.log(`${run.source}: ${run.ok ? `${run.found} marks read, ${run.added} new` : 'FAILED'}${run.message ? `. ${run.message}` : ''}`);
  }
}

console.log(`Finished. ${SOURCES.length - failed} of ${SOURCES.length} sources worked.`);
await pool.end();
process.exitCode = failed ? 1 : 0; // a red cross on GitHub when any source failed
