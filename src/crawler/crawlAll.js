import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const run = promisify(execFile);
const folder = path.dirname(fileURLToPath(import.meta.url));

const SCRIPTS = ['crawlUI.js', 'crawlUNILAG.js'];
const PAUSE_MS = 30 * 1000;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const crawlAll = async () => {
  let failures = 0;

  for (const script of SCRIPTS) {
    console.log('Running', script);

    try {
      const { stdout } = await run('node', [path.join(folder, script)], {
        timeout: 5 * 60 * 1000
      });
      console.log(stdout.trim());
    } catch (error) {
      failures++;
      const details = (error.stdout || '') + (error.stderr || '');
      console.error(script, 'failed:', details.trim() || error.message);
    }

    if (script !== SCRIPTS[SCRIPTS.length - 1]) {
      await wait(PAUSE_MS);
    }
  }

  console.log('Finished. Scripts that failed:', failures);
  process.exit(failures > 0 ? 1 : 0);
};

crawlAll();