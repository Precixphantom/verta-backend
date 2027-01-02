// The switch for Olu, the AI helper. In Render, open verta-backend, then Environment:
//   OLU_ON is missing    nobody sees Olu, and nothing is sent to the AI company
//   OLU_ON = team        only Verta team accounts see Olu, for testing
//   OLU_ON = yes         students see Olu too
// Olu also needs ANTHROPIC_API_KEY. Without it, Olu stays hidden whatever the switch says.
const mode = () => (process.env.ANTHROPIC_API_KEY?.trim() ? (process.env.OLU_ON || '').trim().toLowerCase() : '');

// The first Privacy page that tells students and parents about Olu. Anyone who agreed to an older page cannot use Olu.
export const OLU_PRIVACY_VERSION = '2027-01-02';

// agreedTo is the Privacy page that the parent or school agreed to, or the student if they are 18 or older.
export const mayUseOlu = ({ is_team, agreedTo }) => {
  if (is_team) return ['team', 'yes'].includes(mode());
  return mode() === 'yes' && (agreedTo || '') >= OLU_PRIVACY_VERSION;
};

export const MODEL = 'claude-haiku-5-5';
export const MAX_MESSAGE = 500; // characters. Long messages cost more
export const MESSAGES_A_DAY = 5; // for each student

// The most messages from everyone together in one day, so the credit cannot run out at once.
// To change it, set OLU_MESSAGES_A_DAY in Render.
export const totalADay = () => {
  const set = Number(process.env.OLU_MESSAGES_A_DAY);
  return Number.isInteger(set) && set > 0 ? set : 300;
};
