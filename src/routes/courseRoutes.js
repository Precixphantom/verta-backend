import express from 'express';
import { getCourses, getCourseById, getUniversitiesByCourse } from '../controllers/courseController.js';

const router = express.Router();

// A course id must be a whole number that fits in the database. Anything else cannot exist.
router.param('id', (req, res, next, id) => {
  if (!/^\d{1,9}$/.test(id)) return res.status(404).json({ message: 'Course not found' });
  next();
});

// GET /api/courses
// Returns all courses for the list page
router.get('/', getCourses);

// GET /api/courses/:id
// Returns full course profile by course ID
router.get('/:id', getCourseById);

// GET /api/courses/:id/universities
// Returns universities offering a given course, optional type filter
router.get('/:id/universities', getUniversitiesByCourse);

export default router;