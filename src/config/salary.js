// The one switch for salary figures. They stay saved in the database, but nobody sees them without a proven source.
// To show them: in Render, open verta-backend, then Environment, add SALARY_SOURCE with the source
// and its date, for example "Jobberman salary report, March 2026", and save.
// To hide them again, delete SALARY_SOURCE there.
export const salarySource = () => (process.env.SALARY_SOURCE || '').trim();

// A course as students may see it: the figures with their source, or no figures at all.
export function withSalary(course) {
  const source = salarySource();
  return source
    ? { ...course, salary_source: source }
    : { ...course, salary_range: null, usd_salary_range: null, salary_source: null };
}
