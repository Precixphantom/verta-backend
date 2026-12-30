import express from 'express';
import { getAptitudeResult } from '../controllers/aptitudeController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { getInterestItems, setDepartment, submitInterest } from '../controllers/interestController.js';

const router = express.Router();

// GET /api/aptitude/result
// Protected: returns a locked student's saved result, retrievable anytime
router.get('/result', requireAuth, getAptitudeResult);

// Every route below needs a login
router.post('/department', requireAuth, setDepartment);
router.get('/items', requireAuth, getInterestItems);
router.post('/submit-ratings', requireAuth, submitInterest);

export default router;