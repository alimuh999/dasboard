const express = require('express');
const { PrismaClient } = require('@prisma/client');

const router = express.Router();
const prisma = new PrismaClient();

// Get dashboard summary
router.get('/summary', async (req, res) => {
  try {
    const store = await prisma.store.findFirst({
      where: { userId: req.user.id, isActive: true }
    });

    if (!store) {
      return res.status(404).json({ error: 'No active store found' });
    }

    // Get total orders
    const totalOrders = await prisma.order.count({
      where: { storeId: store.id }
    });

    // Get total revenue
    const revenueResult = await prisma.order.aggregate({
      where: { storeId: store.id },
      _sum: { totalAmount: true }
    });

    // Get recent orders
    const recentOrders = await prisma.order.findMany({
      where: { storeId: store.id },
      include: { customer: true },
      orderBy: { createdAt: 'desc' },
      take: 10
    });

    // Get inventory summary
    const inventory = await prisma.product.findMany({
      where: { storeId: store.id },
      select: {
        name: true,
        stock: true,
        price: true
      }
    });

    res.json({
      totalOrders,
      totalRevenue: revenueResult._sum.totalAmount || 0,
      recentOrders,
      inventory
    });
  } catch (error) {
    console.error('Dashboard summary error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;