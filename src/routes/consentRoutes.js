import express from 'express';
import { answerLink, askParent, checkCode, openLink } from '../controllers/consentController.js';
import { askLimiter, codeLimiter } from '../middleware/loginLimiter.js';

const router = express.Router();

router.post('/ask', ...askLimiter, askParent);
router.post('/open', openLink); // the link is the protection, and nobody can guess one
router.post('/answer', answerLink);
router.post('/check', codeLimiter, checkCode);

export default router;
