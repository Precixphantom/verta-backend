import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import aptitudeRoutes from './routes/aptitudeRoutes.js';
import courseRoutes from './routes/courseRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import authRoutes from './routes/authRoutes.js';
import trackRoutes from './routes/trackRoutes.js'
import guideRoutes from './routes/guideRoutes.js'
import reviewRoutes from './routes/reviewRoutes.js';
import consentRoutes from './routes/consentRoutes.js';
import teamRoutes from './routes/teamRoutes.js';

const app = express();

// On Render, the visitor's own address is third from the end of the list of addresses a request came through.
// With 1, the app reads Render's inner address instead, and the whole country shares the same limits.
app.set('trust proxy', 3);

app.use(helmet());
app.use(cors());
app.use(express.json());

app.get('/', (req, res) => {
    res.status(200).json({
        message: 'Verta API is live'
    });
});

// auth routes
app.use('/api/auth', authRoutes);

// Aptitude quiz routes
app.use('/api/aptitude', aptitudeRoutes);

// Course and university routes
app.use('/api/courses', courseRoutes);

// track routes
app.use('/api/tracks', trackRoutes);

// Cut-off review page, for approved team members only.
// It must stay above the guide routes, which also start with /api.
app.use('/api/review', reviewRoutes);

// Parents agreeing, and the team page with school codes. These must stay above the guide routes too.
app.use('/api/consent', consentRoutes);
app.use('/api/team', teamRoutes);

// guide routes
app.use('/api', guideRoutes);

// Olu chatbot route
app.use('/api/chat', chatRoutes);

// No route matched. Answer in JSON, like every other route.
app.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
});

// Express sends broken requests here, for example JSON that cannot be read.
// All four arguments are needed: that is how Express knows this handles errors.
app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status >= 400 && error.status < 500 ? error.status : 500;
    if (status === 500) console.error('Unhandled error:', error.message);
    res.status(status).json({ error: status === 500 ? 'Internal server error' : 'The request could not be read' });
});

export default app;