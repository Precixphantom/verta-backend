import express from 'express';
import { chat } from '../controllers/chatController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = express.Router();

// POST /api/chat
// Olu, the AI helper. Hidden until OLU_ON is set in Render: see src/config/olu.js.
router.post('/', requireAuth, chat);

export default router;
