// The words and look of the "forgot my password" email.
// To change the words, edit both versions below, so they always say the same thing.
// Some email apps only show the plain one, and having both helps keep the email out of spam.

// The first name, for "Hi Ada,". Anyone can type anything as their name when they sign up, even a web address
// or code, so only a normal looking name is used. Everything else gets "Hi there,".
export const firstName = (fullName) => {
  const [first] = String(fullName ?? '').trim().split(/\s+/);
  return /^\p{L}[\p{L}\p{M}'’-]{1,24}$/u.test(first) ? first : 'there';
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

// Email apps understand only simple HTML: tables for the layout, and the style written on each part.
// Some do not show the three colour blend, so each part has a plain green behind it.
// It has no pictures, because many email apps hide them.
const BLEND = 'background-color:#3ddc84;background-image:linear-gradient(135deg,#3ddc84,#ffd84d 50%,#ff6b9d)';
const P = 'margin:0 0 16px;font-size:16px;line-height:1.6';
const SMALL = 'margin:0 0 16px;font-size:14px;line-height:1.6;color:#4a5f53';

const htmlVersion = (name, link) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Reset your Verta password</title>
</head>
<body style="margin:0;padding:0;background-color:#fffbf0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#fffbf0">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;background-color:#ffffff;border:2px solid #10221a;border-radius:18px">
<tr><td style="padding:28px 24px;font-family:Poppins,Arial,sans-serif;color:#10221a">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px"><tr>
<td valign="middle"><div style="width:16px;height:16px;border-radius:50%;font-size:0;line-height:0;${BLEND}">&nbsp;</div></td>
<td style="padding-left:8px;font-size:20px;font-weight:bold;color:#10221a">Verta</td>
</tr></table>
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;color:#10221a">Forgot your password? No wahala.</h1>
<p style="${P}">Hi ${name},</p>
<p style="${P}">It happens to the best of us. Tap the button to choose a new password, then get back to planning your future.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr>
<td align="center" bgcolor="#3ddc84" style="border-radius:99px;border:2px solid #10221a;${BLEND}"><a href="${link}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:bold;color:#10221a;text-decoration:none">Reset my password</a></td>
</tr></table>
<p style="${SMALL}">This link works once and expires in 1 hour.</p>
<p style="${SMALL}">Didn’t ask for this? You can ignore this email. Your password is still the same.</p>
<p style="margin:0;font-size:16px;line-height:1.6">See you inside,<br>The Verta team</p>
</td></tr>
<tr><td align="center" style="padding:16px 24px;border-top:1px solid #d9e6dd;font-family:Poppins,Arial,sans-serif;font-size:13px;color:#4a5f53">Don’t just pick a course. Plan it.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

export const resetEmail = (fullName, link) => {
  const name = firstName(fullName);
  return { subject: 'Reset your Verta password', text: textVersion(name, link), html: htmlVersion(name, link) };
};
