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
let blocked = 0;
const note = (source, message) => {
  blocked += 1;
  // GitHub shows a ::notice:: line on the front page of the run.
  console.log(`${process.env.GITHUB_ACTIONS ? '::notice::' : ''}${source}: BLOCKED. ${message}`);
};

for (const source of SOURCES) {
  if (practice) {
    try {
      const marks = await readSource(source);
      console.log(`${source.key}: ${marks.length} marks, for example`, marks.slice(0, 3));
    } catch (error) {
      if (error.blocked) { note(source.key, error.message); continue; }
      failed += 1;
      console.error(`${source.key}: FAILED. ${error.message}`);
    }
  } else {
    const run = await crawlSource(source);
    if (run.blocked) { note(run.source, run.message); continue; }
    if (!run.ok) failed += 1;
    console.log(`${run.source}: ${run.ok ? `${run.found} marks read, ${run.added} new` : 'FAILED'}${run.message ? `. ${run.message}` : ''}`);
  }
}

console.log(`Finished. ${SOURCES.length - failed - blocked} of ${SOURCES.length} sources worked, ${blocked} blocked, ${failed} failed.`);
await pool.end();
process.exitCode = failed ? 1 : 0; // a red cross on GitHub when any source failed. A school known to block us does not count
