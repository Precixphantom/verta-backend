import { P, SMALL, button, emailPage } from './emailLook.js';

// The two emails a parent or guardian can get.
// To change the words, edit both versions of an email, so they always say the same thing.
// name is the student's first name. It was checked when it was typed, so it can only be letters.

const CONTACT = 'vertavee@gmail.com';

export const askParentEmail = (name, link) => ({
  subject: `${name} needs your permission to use Verta`,
  text: `${name} wants to use Verta

Hello,

${name} gave us this email address and asked us to write to you. Verta is a free website that helps secondary school students in Nigeria choose what to study.

${name} is under 18, so we need a parent or guardian to agree first. Open this private link to read about Verta and give your answer.

${link}

The link works for 7 days. Please do not send it to ${name}, because the answer must come from you. If you do nothing, we delete ${name}’s first name and your email.

Don’t know ${name}? You can ignore this email.

Questions? Write to ${CONTACT}.

Thank you,
The Verta team

Don’t just pick a course. Plan it.`,
  html: emailPage('Verta needs your permission', `${name} wants to use Verta`, `<p style="${P}">Hello,</p>
<p style="${P}">${name} gave us this email address and asked us to write to you. Verta is a free website that helps secondary school students in Nigeria choose what to study.</p>
<p style="${P}">${name} is under 18, so we need a parent or guardian to agree first. Tap the button to read about Verta and give your answer.</p>
${button(link, 'Read and answer')}
<p style="${SMALL}">The link works for 7 days. Please do not send it to ${name}, because the answer must come from you. If you do nothing, we delete ${name}’s first name and your email.</p>
<p style="${SMALL}">Don’t know ${name}? You can ignore this email.</p>
<p style="${SMALL}">Questions? Write to ${CONTACT}.</p>
<p style="margin:0;font-size:16px;line-height:1.6">Thank you,<br>The Verta team</p>`),
});

export const codeEmail = (name, code) => ({
  subject: `${name}’s Verta code`,
  text: `Thank you for agreeing

Give ${name} this code. ${name} will use it to finish signing up.

${code}

It works once, within 30 days.

Changed your mind? You can ask us to see, correct or delete ${name}’s information, or take back your permission, at any time. Write to ${CONTACT}.

The Verta team

Don’t just pick a course. Plan it.`,
  html: emailPage('Your Verta code', 'Thank you for agreeing', `<p style="${P}">Give ${name} this code. ${name} will use it to finish signing up.</p>
<p style="margin:0 0 16px;padding:16px;border:2px dashed #10221a;border-radius:12px;text-align:center;font-size:26px;font-weight:bold;letter-spacing:3px">${code}</p>
<p style="${SMALL}">It works once, within 30 days.</p>
<p style="${SMALL}">Changed your mind? You can ask us to see, correct or delete ${name}’s information, or take back your permission, at any time. Write to ${CONTACT}.</p>
<p style="margin:0;font-size:16px;line-height:1.6">The Verta team</p>`),
});
