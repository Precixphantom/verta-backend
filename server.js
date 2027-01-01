import dotenv from 'dotenv';
dotenv.config();

import app from './src/app.js';
import { deleteExpired } from './src/services/deleteExpired.js';

const PORT = process.env.PORT || 7735;

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

// Delete parent requests that ran out, when the server wakes up and then every hour.
const tidy = () => deleteExpired().catch((error) => console.error('deleteExpired error:', error.message));
tidy();
setInterval(tidy, 60 * 60 * 1000);
