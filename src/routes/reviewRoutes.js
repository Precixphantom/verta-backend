import express from 'express';
import { requireAuth, requireReviewer } from '../middleware/authMiddleware.js';
import { approveAll, approveCutoff, getCutoffs, getReviewCourses, rejectCutoff, undoCutoff } from '../controllers/reviewController.js';

const router = express.Router();

router.use(requireAuth, requireReviewer); // every route below is for reviewers only

// An id must be a whole number that fits in the database.
router.param('id', (req, res, next, id) => {
  if (!/^\d{1,9}$/.test(id)) return res.status(404).json({ error: 'Not found' });
  next();
});

router.get('/cutoffs', getCutoffs); // ?status=pending | approved | rejected
router.get('/universities/:id/courses', getReviewCourses);
router.post('/cutoffs/:id/approve', approveCutoff); // body: { course_university_id } only when the course must be picked
router.post('/approve-all', approveAll); // body: { ids } from one school
router.post('/cutoffs/:id/reject', rejectCutoff);
router.post('/cutoffs/:id/undo', undoCutoff);

export default router;
