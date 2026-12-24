/**
 * Routes under /api/account. All require sign-in.
 */
const express = require('express');
const {
  getCoins, updateProfile, changePassword, logoutAll, listAddresses, addAddress, updateAddress, deleteAddress,
} = require('../controllers/accountController');
const { protect } = require('../middleware/authMiddleware');
const { getReferral } = require('../controllers/accountController');

const router = express.Router();

router.use(protect);
router.get('/coins', getCoins);
router.get('/referral', getReferral);
router.put('/profile', updateProfile);
router.put('/password', changePassword);
router.post('/logout-all', logoutAll);
router.get('/addresses', listAddresses);
router.post('/addresses', addAddress);
router.put('/addresses/:addressId', updateAddress);
router.delete('/addresses/:addressId', deleteAddress);

module.exports = router;
