import Anthropic from '@anthropic-ai/sdk';
import { MODEL } from '../config/olu.js';
import { lookUp, shortList } from './oluData.js';
import { oluPrompt } from './oluPrompt.js';

const LOOK_UP = {
  name: 'look_up',
  description: 'Gets the details Verta has about courses and universities: requirements, careers, where a course is offered and verified cutoffs. Use the exact names from the lists.',
  input_schema: {
    type: 'object',
    properties: {
      courses: { type: 'array', items: { type: 'string' }, description: 'Up to 4 course names' },
      universities: { type: 'array', items: { type: 'string' }, description: 'Up to 2 university names, to see what each one offers' },
    },
  },
};
const CANNOT = 'I can\u2019t help with that one. I can talk about courses, universities, JAMB subjects and careers. If something is worrying you, please talk to an adult you trust.';

// The prompt asks for plain text, but a model sometimes slips, and the chat shows symbols as they are.
const clean = (text) => text
  .replace(/^[ \t]*[*-][ \t]+/gm, '\u2022 ')
  .replace(/^#+\s*/gm, '')
  .replace(/\*/g, '')
  .replace(/\n{3,}/g, '\n\n')
  .trim();

// Answers the last message. Messages look like { role: 'user' or 'assistant', content: 'text' }.
// Only the chat itself goes to Anthropic: no name, email, level or result.
export const askOlu = async (chat) => {
  const claude = new Anthropic({ timeout: 25000, maxRetries: 1 }); // reads ANTHROPIC_API_KEY
  const messages = [...chat];
  const system = [{ type: 'text', text: oluPrompt(await shortList()), cache_control: { type: 'ephemeral' } }]; // repeats cost a tenth
  const used = { new: 0, saved: 0, repeated: 0, out: 0 };

  for (let turn = 1; turn <= 3; turn += 1) {
    const answer = await claude.messages.create({
      model: MODEL, max_tokens: 2000, output_config: { effort: 'low' }, system, messages,
      tools: [LOOK_UP], tool_choice: { type: turn < 3 ? 'auto' : 'none' }, // the last turn must be an answer
    });
    used.new += answer.usage.input_tokens;
    used.saved += answer.usage.cache_creation_input_tokens || 0;
    used.repeated += answer.usage.cache_read_input_tokens || 0;
    used.out += answer.usage.output_tokens;

    if (answer.stop_reason !== 'tool_use') {
      console.log('Olu used', JSON.stringify(used)); // for working out the cost. Never what was typed
      if (answer.stop_reason === 'refusal') return CANNOT;
      const text = clean(answer.content.filter((part) => part.type === 'text').map((part) => part.text).join('\n'));
      if (!text) throw new Error(`no answer, ${answer.stop_reason}`);
      return text;
    }
    messages.push({ role: 'assistant', content: answer.content });
    messages.push({ role: 'user', content: await Promise.all(answer.content.filter((part) => part.type === 'tool_use')
      .map(async (part) => ({ type: 'tool_result', tool_use_id: part.id, content: await lookUp(part.input) }))) });
  }
  throw new Error('no answer after looking things up');
};
