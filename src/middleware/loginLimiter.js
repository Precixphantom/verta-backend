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
