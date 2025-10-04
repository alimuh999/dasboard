const { PrismaClient } = require('@prisma/client');
const Shopify = require('shopify-api-node');
const axios = require('axios');
const crypto = require('crypto');

const prisma = new PrismaClient();

class StoreService {
  // Shopify OAuth connection
  async connectShopify(userId, shop, accessToken) {
    try {
      const shopify = new Shopify({
        shopName: shop,
        accessToken: accessToken
      });

      // Verify connection by fetching shop info
      const shopInfo = await shopify.shop.get();

      const store = await prisma.store.upsert({
        where: {
          userId_platform: {
            userId,
            platform: 'shopify'
          }
        },
        update: {
          storeUrl: shop,
          accessToken: accessToken,
          isActive: true
        },
        create: {
          userId,
          platform: 'shopify',
          storeUrl: shop,
          accessToken: accessToken,
          isActive: true
        }
      });

      // Register webhooks
      await this.registerShopifyWebhooks(shop, accessToken);

      return store;
    } catch (error) {
      throw new Error(`Shopify connection failed: ${error.message}`);
    }
  }

  // WooCommerce connection
  async connectWooCommerce(userId, storeUrl, consumerKey, consumerSecret) {
    try {
      // Verify connection by fetching orders
      const response = await axios.get(`${storeUrl}/wp-json/wc/v3/orders`, {
        auth: {
          username: consumerKey,
          password: consumerSecret
        },
        params: {
          per_page: 1
        }
      });

      const store = await prisma.store.upsert({
        where: {
          userId_platform: {
            userId,
            platform: 'woocommerce'
          }
        },
        update: {
          storeUrl,
          apiKey: consumerKey,
          apiSecret: consumerSecret,
          isActive: true
        },
        create: {
          userId,
          platform: 'woocommerce',
          storeUrl,
          apiKey: consumerKey,
          apiSecret: consumerSecret,
          isActive: true
        }
      });

      return store;
    } catch (error) {
      throw new Error(`WooCommerce connection failed: ${error.message}`);
    }
  }

  async registerShopifyWebhooks(shop, accessToken) {
    const webhooks = [
      { topic: 'orders/create', address: `${process.env.BACKEND_URL}/webhooks/shopify/orders/create` },
      { topic: 'orders/updated', address: `${process.env.BACKEND_URL}/webhooks/shopify/orders/updated` },
      { topic: 'products/create', address: `${process.env.BACKEND_URL}/webhooks/shopify/products/create` },
      { topic: 'products/update', address: `${process.env.BACKEND_URL}/webhooks/shopify/products/update` }
    ];

    const shopify = new Shopify({ shopName: shop, accessToken });

    for (const webhook of webhooks) {
      try {
        await shopify.webhook.create(webhook);
      } catch (error) {
        console.log(`Webhook ${webhook.topic} might already exist`);
      }
    }
  }
}

module.exports = new StoreService();