# Verta's emails

Password resets and the two emails to parents all go out this way.

Emails are sent by a small script inside a Gmail account, because Render's free plan blocks normal email sending.
Google allows about 100 emails a day from a free Gmail account.

## Set it up once

1. Sign in to the Gmail account students should see. Open https://script.google.com and click **New project**.
2. Delete what is there, paste the script below and save.
3. Open **Project Settings** (the gear), then **Script Properties**. Add `SECRET` with a long random value.
4. Click **Deploy**, **New deployment**, and choose **Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone**.
5. Click **Deploy** and allow it to send email. Google may warn that it has not checked the app. It is your own script: choose **Advanced**, then **Go to** the project.
6. Copy the **Web app** address, which ends in `/exec`.
7. In Render, open verta-backend, then **Environment**. Add `RESET_MAIL_URL` (that address) and `RESET_MAIL_SECRET` (the same value as `SECRET`), and save.

Never put either value in the code or in a chat.

## The script

```js
function doPost(e) {
  var answer;
  try {
    var mail = JSON.parse(e.postData.contents);
    var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!secret || mail.secret !== secret) throw new Error('wrong secret');
    MailApp.sendEmail({ to: mail.to, subject: mail.subject, body: mail.text, htmlBody: mail.html, name: 'Verta' });
    answer = { sent: true };
  } catch (error) {
    answer = { error: error.message };
  }
  return ContentService.createTextOutput(JSON.stringify(answer)).setMimeType(ContentService.MimeType.JSON);
}
```

If you change the script, use **Deploy**, **Manage deployments**, and the pencil to publish a **New version**. That keeps the same address.

The words are in `src/services/resetEmail.js` and `src/services/parentEmails.js`, so changing them does not need a new script.

## If emails stop

Look in Render's logs for `Reset email not sent`, `Parent email not sent` or `Code email not sent`.

* `wrong secret`: the two secrets are not the same.
* `did not answer in JSON`: **Who has access** is not **Anyone**, or the address is wrong.
* `Service invoked too many times`: the daily limit is used up. It opens again within 24 hours.
