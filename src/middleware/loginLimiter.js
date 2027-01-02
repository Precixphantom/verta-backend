import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

// Slows down password guessing.
// After 10 failed tries in 15 minutes, further tries are refused for a while.
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes, written in milliseconds
  limit: 10,
  skipSuccessfulRequests: true, // correct logins are not counted
  // Count each email from each network separately, so one student's
  // mistakes do not block a whole school.
  keyGenerator: (req) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    return `${ipKeyGenerator(req.ip)}:${email}`;
  },
  message: { message: 'Too many failed attempts. Please wait 15 minutes and try again.' },
});

// Stops someone guessing the current password on a phone that was left logged in.
// This runs after requireAuth, so req.userId is always there.
export const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `student:${req.userId}`,
  message: { message: 'Too many failed attempts. Please wait 15 minutes and try again.' },
});

// The reset email has a daily limit, so nobody should be able to use it up or fill a student's inbox.
// At most 3 emails an hour to one address, and 30 an hour from one network, which a school can share.
const oneHour = { windowMs: 60 * 60 * 1000, message: { message: 'Too many requests. Please wait an hour, then try again.' } };
export const forgotLimiter = [
  rateLimit({ ...oneHour, limit: 30 }),
  rateLimit({ ...oneHour, limit: 3, keyGenerator: (req) => `email:${String(req.body?.email || '').trim().toLowerCase()}` }),
];

// A parent gets at most 3 emails a day because of these requests, whoever asks, and one network can ask 30 times an hour.
export const askLimiter = [
  rateLimit({ ...oneHour, limit: 30 }),
  rateLimit({
    windowMs: 24 * 60 * 60 * 1000, limit: 3,
    skipFailedRequests: true, // a typing mistake, or an email that did not go out, is not counted
    keyGenerator: (req) => `parent:${String(req.body?.parent_email || '').trim().toLowerCase()}`,
    message: { code: 'ALREADY_ASKED', message: 'We have already written to this email today. Ask your parent or guardian to check their spam folder.' },
  }),
];

// Stops someone guessing codes. Only wrong codes count, and a school can share one network.
export const codeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  skipSuccessfulRequests: true,
  message: { message: 'Too many wrong codes from this network. Please wait 15 minutes and try again.' },
});

// Slows down bots that create accounts. Counted per network and set high,
// because a whole school can share one internet address.
export const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 1000,
  message: { message: 'Too many new accounts from this network. Please try again in an hour.' },
});

// Every Olu message costs money, so each student gets a fair share.
// This runs after requireAuth, so req.userId is always there.
export const chatLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000, // 1 day
  limit: 20,
  keyGenerator: (req) => `student:${req.userId}`,
  message: { error: 'You have reached today\u2019s message limit. Please come back tomorrow.' },
});
