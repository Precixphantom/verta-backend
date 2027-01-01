# Updating the cut-off marks every year

You do not need to code for this. It takes about 10 minutes for each school.

## When

Schools publish new marks between July and November. From July, the "Check cut-off marks" page in the app
lists every school that still has last year's marks. Students keep seeing the old marks, clearly labelled,
until you approve the new ones.

## What to do

1. Go to the school's **own website** and find the page with the new marks. Never use a blog.
2. Copy the page's address.
3. Open [pages.json](https://github.com/Precixphantom/verta-backend/blob/main/src/crawler/pages.json) on GitHub and click the pencil.
4. Find the school's line. Change two things only: the `session` and the `url`. Keep every quote and comma.

   Before: `"UNN": { "session": "2026/2027", "url": "https://old-address" },`

   After: `"UNN": { "session": "2027/2028", "url": "https://new-address" },`

5. Click **Commit changes**.
6. Open [the crawler](https://github.com/Precixphantom/verta-backend/actions/workflows/crawl.yml), click **Run workflow**, and wait for it to finish.
7. In the app, open Account, then "Check cut-off marks". Compare the new marks with the school's page and approve them.

A name with "JAMB" in it, such as `UI JAMB`, is the page that says which JAMB score the school accepts.
The one without it is the page with the total scores.

## If something goes wrong

The "Check cut-off marks" page says what happened. Nothing is ever saved from a page the crawler does not understand.

| Message | What to do |
| --- | --- |
| The page no longer mentions 2026/2027 | The school changed the page. Find the new one and do the steps above. |
| This school did not let our crawler in | Nothing is broken. Open the school's page yourself and check if the mark changed. If it did, a developer must type it in. |
| The page answered with status 404 | The page was removed. Find the new one. |
| rows I do not understand, or could not find the minimum | The school changed its layout. A developer must update `parsers.js`. |
| The school replaced its scanned file | It is a scan, so a developer must type the new marks into `typedMarks.js`. |
| pages.json has a typing mistake | This shows on GitHub, not in the app. Look for a missing quote or comma on the line you changed. |

`UNIOSUN`, `UNIOSUN JAMB`, `COVENANT` and `PAN-ATLANTIC` are typed out by hand, so changing their line is not enough. Ask a developer.

ABU, OOU, PAAU, Landmark and Bowen showed no marks on their official pages on 31 December 2026. Look again every year.

GitHub can switch off the weekly run when nobody changes the backend for 60 days. If the page in the app says
the crawler has stopped, open the crawler link above and click **Enable workflow**.
