const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const redis = require('redis');
const { PrismaClient } = require('@prisma/client');

const authRoutes = require('./routes/auth');
const storeRoutes = require('./routes/stores');
const webhookRoutes = require('./routes/webhooks');
const dashboardRoutes = require('./routes/dashboard');
const { authenticateToken } = require('./middleware/auth');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    methods: ["GET", "POST"]
  }
});

const prisma = new PrismaClient();

// Redis client for pub/sub
const redisClient = redis.createClient({
  url: process.env.REDIS_URL || 'redis://localhost:6379'
});

const connectRedis = async () => {
  try {
    await redisClient.connect();
    console.log('Connected to Redis');
  } catch (error) {
    console.error('Redis connection error:', error);
  }
};

connectRedis();

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100 // limit each IP to 100 requests per windowMs
});
app.use(limiter);

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/stores', authenticateToken, storeRoutes);
app.use('/api/dashboard', authenticateToken, dashboardRoutes);
app.use('/webhooks', webhookRoutes);

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);

  socket.on('join-dashboard', (storeId) => {
    socket.join(`store-${storeId}`);
    console.log(`User joined store dashboard: ${storeId}`);
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
  });
});

// Function to emit real-time updates
const emitDashboardUpdate = async (storeId, event, data) => {
  io.to(`store-${storeId}`).emit(event, data);
};

// Make io and redisClient available to other modules
app.set('io', io);
app.set('redisClient', redisClient);
app.set('prisma', prisma);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

module.exports = { app, io, redisClient, prisma, emitDashboardUpdate };