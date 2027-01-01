// The look every Verta email shares.
// Email apps understand only simple HTML: tables for the layout, and the style written on each part.
// Some do not show the three colour blend, so each part has a plain green behind it.
// It has no pictures, because many email apps hide them.
export const BLEND = 'background-color:#3ddc84;background-image:linear-gradient(135deg,#3ddc84,#ffd84d 50%,#ff6b9d)';
export const P = 'margin:0 0 16px;font-size:16px;line-height:1.6';
export const SMALL = 'margin:0 0 16px;font-size:14px;line-height:1.6;color:#4a5f53';

export const button = (link, words) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr>
<td align="center" bgcolor="#3ddc84" style="border-radius:99px;border:2px solid #10221a;${BLEND}"><a href="${link}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:bold;color:#10221a;text-decoration:none">${words}</a></td>
</tr></table>`;

// The whole email around a heading and the paragraphs under it.
export const emailPage = (title, heading, body) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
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
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;color:#10221a">${heading}</h1>
${body}
</td></tr>
<tr><td align="center" style="padding:16px 24px;border-top:1px solid #d9e6dd;font-family:Poppins,Arial,sans-serif;font-size:13px;color:#4a5f53">Don’t just pick a course. Plan it.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
