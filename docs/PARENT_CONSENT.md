# Parent permission

In Nigeria everyone under 18 is a child, so a parent or guardian must agree before a student under 18 can have an account.
The server checks this. The pages only make it easy.

## How it works

1. Everyone gives a date of birth first. 18 or older: the normal sign up.
2. Under 18: the student needs a code. It comes from a parent, or from a school.
3. **Parent:** the student types a first name and the parent's email. The parent gets a private link that lasts 7 days.
   If they agree, they see a code and get a copy by email. It works once, within 30 days. If they refuse, the details are deleted at once.
4. **School:** the Verta team makes one code for each signed form, on the page **Settings, Parent permission and school codes**.

The student's page never receives the parent's link. The database keeps only fingerprints of links and codes, so nobody can read them there.

## Settings in Render, Environment

| Name | What it does |
| --- | --- |
| `REQUIRE_BIRTH_DATE` | Set it to `yes` once verta-vee has the new sign up page. Until then, a sign up without a date of birth is accepted, because the old page sends none. |
| `PARENT_EMAILS_A_DAY` | Optional. The most parent requests in a day. It is 40 unless you set it, so password resets keep a share of Gmail's 100 emails a day. |

Changing `JWT_SECRET` stops every unused link and code.

## Routes

| Request | Who | What it does |
| --- | --- | --- |
| `POST /api/consent/ask` `{ first_name, parent_email }` | Anyone | Emails the parent. 429 `ALREADY_ASKED`, 503 `MAIL_FULL` or `MAIL_FAILED`. |
| `POST /api/consent/open` `{ token }` | The link | `state` is `waiting`, `agreed` (with the code) or `used`. 400 `LINK_ENDED`. |
| `POST /api/consent/answer` `{ token, agree, ... }` | The link | Saves the answer. See `consentController.js` for the fields. |
| `POST /api/consent/check` `{ code }` | Anyone | 400 `BAD_CODE` if it cannot be used. |
| `POST /api/auth/delete` `{ password }` | The student | Deletes the account, result and permission for good. |
| `GET /api/team/consents?q=` | Team | Who agreed and when, and how many codes each school used. |
| `POST /api/team/codes` `{ school, count, forms_signed: true }` | Team | Makes school codes. They are shown only once. |
| `POST /api/team/codes/cancel` `{ school }` | Team | Stops a school's unused codes. |
| `DELETE /api/team/consents/:id` | Team | A parent took back their permission. Deletes the student's account too. |

## Who is on the team

Accounts with `is_team` set. To add one: `node src/config/migrate_phase8.js --apply --team their@email.com`

## When the Privacy page changes

1. Add the new date to `src/config/privacy.js` here, and wait until Render has it.
2. Change the words and `PRIVACY_VERSION` in the website.

## Deleting on time

`src/services/deleteExpired.js` runs while the server is awake, and every day from GitHub Actions ("Delete expired parent requests").
GitHub pauses scheduled jobs in a public repository after 60 days with no commits. If that happens, open **Actions** and enable it again.
