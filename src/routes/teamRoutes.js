import express from 'express';
import { cancelCodes, createCodes, getConsents, withdrawConsent } from '../controllers/teamController.js';
import { requireAuth, requireTeam } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(requireAuth, requireTeam); // every route below is for the Verta team only

// An id must be a whole number that fits in the database.
router.param('id', (req, res, next, id) => {
  if (!/^\d{1,9}$/.test(id)) return res.status(404).json({ message: 'Not found' });
  next();
});

router.get('/consents', getConsents);
router.delete('/consents/:id', withdrawConsent);
router.post('/codes', createCodes);
router.post('/codes/cancel', cancelCodes);

export default router;
