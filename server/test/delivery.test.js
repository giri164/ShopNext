const test = require('node:test');
const assert = require('node:assert/strict');
const {
  deliveryOptions, shippingCharge, codCheck, priceOrder, normalizeDelivery,
} = require('../utils/delivery');
const { FREE_SHIPPING_MIN, SHIPPING_FEE, EXPRESS_FEE, COD_FEE, COD_MAX_AMOUNT } = require('../utils/constants');

test('metro, regular and remote PIN codes get different windows', () => {
  const metro = deliveryOptions('560001');
  const other = deliveryOptions('302001');
  const remote = deliveryOptions('744101');
  assert.deepEqual([metro.standard.minDays, metro.standard.maxDays], [2, 4]);
  assert.deepEqual([metro.express.minDays, metro.express.maxDays], [1, 2]);
  assert.deepEqual([other.standard.minDays, other.standard.maxDays], [3, 6]);
  assert.deepEqual([remote.standard.minDays, remote.standard.maxDays], [8, 12]);
  assert.equal(remote.express, null);
  assert.equal(remote.codAvailable, false);
  assert.equal(metro.codAvailable, true);
});

test('delivery windows skip Sundays and are in the future', () => {
  const { standard } = deliveryOptions('110001');
  const from = new Date(standard.from);
  assert.ok(from > new Date());
  assert.notEqual(from.getDay(), 0);
});

test('invalid PIN codes fall back to the regular window', () => {
  assert.equal(deliveryOptions('12').pincode, '');
  assert.equal(deliveryOptions(undefined).standard.minDays, 3);
});

test('shipping is free over the threshold, flat below it, and express is always charged', () => {
  assert.equal(shippingCharge(FREE_SHIPPING_MIN, 'STANDARD'), 0);
  assert.equal(shippingCharge(FREE_SHIPPING_MIN - 1, 'STANDARD'), SHIPPING_FEE);
  assert.equal(shippingCharge(100, 'STANDARD', true), 0);
  assert.equal(shippingCharge(99999, 'EXPRESS', true), EXPRESS_FEE);
  assert.equal(normalizeDelivery('express'), 'EXPRESS');
  assert.equal(normalizeDelivery('anything'), 'STANDARD');
});

test('COD is refused for remote PIN codes and big orders', () => {
  assert.equal(codCheck(500, '744101').ok, false);
  assert.equal(codCheck(COD_MAX_AMOUNT + 1, '560001').ok, false);
  assert.equal(codCheck(COD_MAX_AMOUNT, '560001').ok, true);
  assert.equal(codCheck(500, '').ok, true);
});

test('order pricing adds shipping and the COD fee and applies the discount', () => {
  const online = priceOrder({ itemsPrice: 400, discount: 40, pin: '560001' });
  assert.equal(online.total, 400 - 40 + SHIPPING_FEE);
  const cod = priceOrder({ itemsPrice: 1000, discount: 100, method: 'COD', pin: '560001' });
  assert.equal(cod.codFee, COD_FEE);
  assert.equal(cod.total, 900 + COD_FEE);
  const express = priceOrder({ itemsPrice: 1000, delivery: 'EXPRESS', pin: '560001' });
  assert.equal(express.shipping, EXPRESS_FEE);
  assert.equal(express.window.minDays, 1);
  assert.throws(() => priceOrder({ itemsPrice: 1000, delivery: 'EXPRESS', pin: '744101' }), /Express delivery is not available/);
});
