import { P, SMALL, button, emailPage } from './emailLook.js';

// The words and look of the "forgot my password" email.
// To change the words, edit both versions below, so they always say the same thing.
// Some email apps only show the plain one, and having both helps keep the email out of spam.

// The first name, for "Hi Ada,". Anyone can type anything as their name when they sign up, even a web address
// or code, so only a normal looking name is used. Everything else gets "Hi there,".
export const isFirstName = (name) => /^\p{L}[\p{L}\p{M}'’-]{1,24}$/u.test(name);
export const firstName = (fullName) => {
  const [first] = String(fullName ?? '').trim().split(/\s+/);
  return isFirstName(first) ? first : 'there';
};

const textVersion = (name, link) => `Forgot your password? No wahala.

Hi ${name},

It happens to the best of us. Open this link to choose a new password, then get back to planning your future.

${link}

This link works once and expires in 1 hour.

Didn’t ask for this? You can ignore this email. Your password is still the same.

See you inside,
The Verta team

Don’t just pick a course. Plan it.`;

const htmlVersion = (name, link) => emailPage('Reset your Verta password', 'Forgot your password? No wahala.', `<p style="${P}">Hi ${name},</p>
<p style="${P}">It happens to the best of us. Tap the button to choose a new password, then get back to planning your future.</p>
${button(link, 'Reset my password')}
<p style="${SMALL}">This link works once and expires in 1 hour.</p>
<p style="${SMALL}">Didn’t ask for this? You can ignore this email. Your password is still the same.</p>
<p style="margin:0;font-size:16px;line-height:1.6">See you inside,<br>The Verta team</p>`);

export const resetEmail = (fullName, link) => {
  const name = firstName(fullName);
  return { subject: 'Reset your Verta password', text: textVersion(name, link), html: htmlVersion(name, link) };
};
