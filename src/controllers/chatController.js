import { MAX_MESSAGE, MESSAGES_A_DAY } from '../config/olu.js';
import { askOlu } from '../services/olu.js';
import { canUseOlu, countMessage, everyoneIsDone, giveBack } from '../services/oluAccess.js';
import { answer, fail } from '../services/transaction.js';

const isText = (text, most) => typeof text === 'string' && text.trim() !== '' && text.length <= most;

// The chat so far, sent by the page because Verta does not save chats. Only the newest part is used.
const earlier = (history = []) => {
  if (!Array.isArray(history) || !history.every((m) => ['user', 'assistant'].includes(m?.role) && isText(m.text, m.role === 'user' ? MAX_MESSAGE : 8000))) {
    throw fail(400, 'BAD_MESSAGE', 'The chat could not be read');
  }
  const recent = history.slice(-8).map((m) => ({ role: m.role, content: m.text.trim() }));
  const first = recent.findIndex((m) => m.role === 'user'); // a chat must start with the student
  return first === -1 ? [] : recent.slice(first);
};

// POST /api/chat
// Body: { message, history: [{ role: 'user' or 'assistant', text }] }. Returns { reply, left }.
export const chat = answer(async (req) => {
  if (!(await canUseOlu(req.userId))) throw fail(404, 'OLU_OFF', 'Not found');
  const { message, history } = req.body || {};
  if (!isText(message, MAX_MESSAGE)) throw fail(400, 'BAD_MESSAGE', `Write a message of ${MAX_MESSAGE} characters or fewer`);
  const messages = [...earlier(history), { role: 'user', content: message.trim() }];

  if (await everyoneIsDone()) throw fail(503, 'OLU_FULL', 'Olu has answered a lot of students today. Please come back tomorrow');
  const left = await countMessage(req.userId);
  if (left === null) throw fail(429, 'OLU_LIMIT', `You have used your ${MESSAGES_A_DAY} messages for today. Please come back tomorrow`);

  try {
    return { reply: await askOlu(messages), left };
  } catch (error) {
    console.error('Olu error:', error.status ?? '', error.type ?? error.name, error.status ? '' : error.message); // never what was typed
    await giveBack(req.userId);
    throw fail(503, 'OLU_FAILED', 'Olu could not answer. Please try again');
  }
});
