# Olu, the AI helper

Olu answers questions about the courses and universities in Verta. The answers are written by Claude Haiku 5.5, from Anthropic.
**Olu is hidden until you switch it on.** While it is off, there is no menu link, the page does not exist, and nothing is sent to Anthropic.

## Settings in Render, Environment

| Name | What it does |
| --- | --- |
| `ANTHROPIC_API_KEY` | The key from platform.claude.com. Without it, Olu stays hidden. Never put it in GitHub or a chat. |
| `OLU_ON` | Missing: nobody sees Olu. `team`: only Verta team accounts see it. `yes`: students see it too. |
| `OLU_MESSAGES_A_DAY` | Optional. The most messages in a day from everyone together. It is 300 unless you set it. |

## Before students see it

1. Buy credit at platform.claude.com, and keep auto reload off.
2. Add the key, and set `OLU_ON` to `team`. Log in with a team account and test real questions, including a sad one and a rude one.
3. Read the cost in Render's logs: each answer writes a line that starts with `Olu used`. `new` costs $0.10 a million, `saved` $0.125, `repeated` $0.01 and `out` $0.50 (prices on 2 January 2027).
4. Call the two numbers Olu gives to a student in distress, 112 and 0800 800 8001. They are in `src/services/oluPrompt.js`.
5. Check that verta-vee has the Privacy page of 2 January 2027 or later.
6. Set `OLU_ON` to `yes`.

To switch Olu off, delete `OLU_ON`. Students may keep an open chat page, but it stops answering at once.

## Who can use it

Team accounts, and students whose permission is for the Privacy page of 2 January 2027 or later, because older pages did not mention Olu.
For a student under 18, the page that the parent saw is the one that counts. School forms must be the version that mentions Olu.

## Limits

- 5 messages a day for each student, counted in the `olu_days` table, starting again at midnight in Nigeria. A message that fails is given back.
- 500 characters a message. Olu sees at most the last 8 messages of the chat.

## What is saved

The chat is not saved. `olu_days` keeps only how many messages each student sent each day, for about 7 days.
Anthropic receives the chat, and no name, email, level or result.

## If Olu stops answering

Students see “Olu couldn’t answer this time”. Render's logs have a line that starts with `Olu error`. `400` or `402` usually means the credit
has finished, `401` means the key is wrong, and `429` or `529` means Anthropic is busy. Look at platform.claude.com first.

## Files

`src/config/olu.js` the switch and limits, `src/services/oluPrompt.js` the rules, `src/services/oluData.js` what Olu may know,
`src/services/olu.js` the call to Anthropic, `src/services/oluAccess.js` who may use it and the counts.
