import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { authMiddleware } from './middleware/auth';
import cryptoRoutes from './routes/crypto';
import fdRoutes from './routes/fd';
import goldRoutes from './routes/gold';
import marketRoutes from './routes/market';
import portfolioRoutes from './routes/portfolio';
import stockRoutes from './routes/stocks';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const app = express();

app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173' }));
app.use(express.json());

app.use(express.static(path.resolve(__dirname, '../../frontend/dist')));

app.use('/api/market', authMiddleware, marketRoutes);
app.use('/api/gold', authMiddleware, goldRoutes);
app.use('/api/stocks', authMiddleware, stockRoutes);
app.use('/api/fd', authMiddleware, fdRoutes);
app.use('/api/crypto', authMiddleware, cryptoRoutes);
app.use('/api/portfolio', authMiddleware, portfolioRoutes);

app.use((_req, res) => {
  res.sendFile(path.resolve(__dirname, '../../frontend/dist/index.html'));
});

const PORT = process.env.PORT || 3001;

if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => {
    console.log(`Backend running on http://localhost:${PORT}`);
  });
}

export default app;
