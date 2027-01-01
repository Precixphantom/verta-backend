// Sends one email through a small Google Apps Script in Verta's Gmail.
// Render's free plan blocks normal email sending, but it allows this, because it is a web request.
// The script itself, and how to set it up, are in docs/RESET_EMAIL.md.
// Render > Environment needs: RESET_MAIL_URL and RESET_MAIL_SECRET.

// A link may only ever open one of our own sites. The first one is used if the request came from anywhere else.
const SITES = ['https://verta-vee.vercel.app', 'https://vertapreview.vercel.app', 'http://localhost:5173'];
export const siteFor = (origin) => (SITES.includes(origin) ? origin : SITES[0]);

export const mailIsReady = () => Boolean(process.env.RESET_MAIL_URL && process.env.RESET_MAIL_SECRET);

// mail is { subject, text, html }. kind is only for the log, which never says who the email was for.
export async function sendMail(kind, to, mail) {
  const res = await fetch(process.env.RESET_MAIL_URL, {
    method: 'POST',
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ secret: process.env.RESET_MAIL_SECRET, to, ...mail }),
  });
  // Apps Script answers 200 even when it fails, so read what it says. An HTML page here means it is not set to "Anyone".
  const answer = await res.json().catch(() => ({ error: 'the script did not answer in JSON' }));
  if (!answer.sent) throw new Error(`${kind} email not sent: ${answer.error}`);
}
