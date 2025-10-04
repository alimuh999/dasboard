const express = require('express');
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');
const { emitDashboardUpdate } = require('../server');

const router = express.Router();
const prisma = new PrismaClient();

// Shopify webhook verification
const verifyShopifyWebhook = (req, res, next) => {
  const hmac = req.headers['x-shopify-hmac-sha256'];
  const body = JSON.stringify(req.body);
  
  const generatedHash = crypto
    .createHmac('sha256', process.env.SHOPIFY_WEBHOOK_SECRET)
    .update(body, 'utf8')
    .digest('base64');

  if (hmac !== generatedHash) {
    return res.status(401).send('Webhook verification failed');
  }
  
  next();
};

// Shopify order created webhook
router.post('/shopify/orders/create', verifyShopifyWebhook, async (req, res) => {
  try {
    const order = req.body;
    const store = await prisma.store.findFirst({
      where: { storeUrl: order.shop_domain }
    });

    if (!store) {
      return res.status(404).send('Store not found');
    }

    // Save order to database
    const savedOrder = await prisma.order.upsert({
      where: {
        storeId_platformId: {
          storeId: store.id,
          platformId: order.id.toString()
        }
      },
      update: {
        totalAmount: parseFloat(order.total_price),
        status: order.financial_status,
        items: order.line_items,
        customerData: order.customer
      },
      create: {
        storeId: store.id,
        platformId: order.id.toString(),
        totalAmount: parseFloat(order.total_price),
        status: order.financial_status,
        currency: order.currency,
        items: order.line_items,
        customerData: order.customer
      }
    });

    // Update customer data
    if (order.customer) {
      await prisma.customer.upsert({
        where: {
          storeId_platformId: {
            storeId: store.id,
            platformId: order.customer.id.toString()
          }
        },
        update: {
          email: order.customer.email,
          firstName: order.customer.first_name,
          lastName: order.customer.last_name,
          totalOrders: { increment: 1 },
          totalSpent: { increment: parseFloat(order.total_price) }
        },
        create: {
          storeId: store.id,
          platformId: order.customer.id.toString(),
          email: order.customer.email,
          firstName: order.customer.first_name,
          lastName: order.customer.last_name,
          totalOrders: 1,
          totalSpent: parseFloat(order.total_price)
        }
      });
    }

    // Emit real-time update
    emitDashboardUpdate(store.id, 'new-order', savedOrder);

    res.status(200).send('Webhook processed');
  } catch (error) {
    console.error('Error processing Shopify order webhook:', error);
    res.status(500).send('Internal server error');
  }
});

// WooCommerce webhook handler
router.post('/woocommerce', async (req, res) => {
  try {
    const { store_id, event, data } = req.body;
    
    const store = await prisma.store.findFirst({
      where: { id: store_id }
    });

    if (!store) {
      return res.status(404).send('Store not found');
    }

    switch (event) {
      case 'order.created':
        const savedOrder = await prisma.order.upsert({
          where: {
            storeId_platformId: {
              storeId: store.id,
              platformId: data.id.toString()
            }
          },
          update: {
            totalAmount: parseFloat(data.total),
            status: data.status,
            items: data.line_items,
            customerData: data.billing
          },
          create: {
            storeId: store.id,
            platformId: data.id.toString(),
            totalAmount: parseFloat(data.total),
            status: data.status,
            currency: data.currency,
            items: data.line_items,
            customerData: data.billing
          }
        });

        emitDashboardUpdate(store.id, 'new-order', savedOrder);
        break;

      case 'product.updated':
        // Handle product updates
        break;
    }

    res.status(200).send('Webhook processed');
  } catch (error) {
    console.error('Error processing WooCommerce webhook:', error);
    res.status(500).send('Internal server error');
  }
});

module.exports = router;