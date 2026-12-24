const test = require('node:test');
const assert = require('node:assert/strict');
const { checkVpa } = require('../controllers/paymentController');
const { csvCell, ordersToCsv } = require('../services/orderService');

test('UPI IDs are checked for format and known handles', () => {
  assert.deepEqual(checkVpa('Test@OkAxis'), { valid: true, vpa: 'test@okaxis', app: 'Google Pay' });
  assert.equal(checkVpa('9876543210@ybl').app, 'PhonePe');
  assert.equal(checkVpa('fail@nestpay').valid, true);
  assert.equal(checkVpa('someone@unknownbank').valid, false);
  assert.equal(checkVpa('no-at-sign').valid, false);
  assert.equal(checkVpa('a@ybl').valid, false);
  assert.equal(checkVpa('').valid, false);
});

test('CSV cells are quoted and spreadsheet formulas are neutralised', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell('+91 98765'), "'+91 98765");
  assert.equal(csvCell('-5'), "'-5");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell(null), '');
});

test('orders export starts with a BOM and one row per order', () => {
  const csv = ordersToCsv([{
    orderNo: 'SN12345678', createdAt: '2026-12-01T10:00:00Z', user: { name: 'A', email: 'a@x.com' },
    shippingAddress: { fullName: '=cmd', phone: '9876543210', city: 'Pune', state: 'MH', postalCode: '411001' },
    items: [{ name: 'Lipstick', qty: 2 }], itemsPrice: 800, shippingPrice: 0, totalPrice: 800,
    payment: { method: 'UPI', status: 'PAID' }, status: 'PAID',
  }]);
  assert.ok(csv.startsWith('\uFEFF'));
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 2);
  assert.match(lines[1], /SN12345678/);
  assert.match(lines[1], /'=cmd/);
});
