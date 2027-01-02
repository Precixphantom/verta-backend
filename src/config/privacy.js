// Every version of the Privacy page that someone can agree to, newest first. Each one is the date written on the page.
// When the page changes: add the new date here FIRST and put this live, then change PRIVACY_VERSION in the
// website's src/config/settings.js. Keep the old dates, because saved permissions point to them.
export const PRIVACY_VERSIONS = ['2027-01-02', '2027-01-01'];

// The age at which a student can agree for themselves. In Nigeria, everyone under 18 is a child.
export const ADULT_AGE = 18;

// The old sign up page sends no date of birth, and verta-vee uses this same server. So a sign up without one is
// allowed until REQUIRE_BIRTH_DATE is set to yes in Render, Environment. Do that as soon as verta-vee has the new page.
export const birthDateIsRequired = () => process.env.REQUIRE_BIRTH_DATE?.trim().toLowerCase() === 'yes';
