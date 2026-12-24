/**
 * Routes under /api/admin. Every route requires sign-in AND the admin role.
 */
const express = require('express');
const { protect, admin } = require('../middleware/authMiddleware');
const {
  getAnalytics, getInventory, updateStock, getCustomers, setCustomerBlocked, exportOrders, exportProducts,
  listMessages, updateMessage, removeMessage, listSubscribers, exportSubscribers,
} = require('../controllers/adminController');

const router = express.Router();
router.use(protect, admin);
router.get('/analytics', getAnalytics);
router.get('/inventory', getInventory);
router.put('/inventory/:id', updateStock);
router.get('/customers', getCustomers);
router.put('/customers/:id/block', setCustomerBlocked);
router.get('/orders.csv', exportOrders);
router.get('/products.csv', exportProducts);
router.get('/messages', listMessages);
router.put('/messages/:id', updateMessage);
router.delete('/messages/:id', removeMessage);
router.get('/subscribers', listSubscribers);
router.get('/subscribers.csv', exportSubscribers);

module.exports = router;
