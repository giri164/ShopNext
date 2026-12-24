/**
 * PIN code lookup. Asks the free India Post API for the city and state and
 * caches each answer for 24 hours. If the API is down, checkout still works and
 * the delivery estimate falls back to standard values.
 */
const { checkPincode } = require('../utils/validation');
const { deliveryOptions } = require('../utils/delivery');

const cache = new Map();
const CACHE_MS = 24 * 60 * 60 * 1000;
// Query India Post for one PIN code; returns null when the code is unknown.
const lookup = async (pin) => {
  const hit = cache.get(pin);
  if (hit && hit.at > Date.now() - CACHE_MS) return hit.value;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`https://api.postalpincode.in/pincode/${pin}`, { signal: controller.signal });
    if (!response.ok) return null;
    const [result] = await response.json();
    const offices = result?.Status === 'Success' ? result.PostOffice || [] : [];
    const value = offices.length
      ? { found: true, city: offices[0].District, state: offices[0].State, areas: [...new Set(offices.map((o) => o.Name))].slice(0, 8) }
      : { found: false };
    cache.set(pin, { at: Date.now(), value });
    return value;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

// GET /api/pincode/:pin: serviceability, city/state and delivery windows for Standard and Express.
const checkDelivery = async (req, res) => {
  const pin = checkPincode(req.params.pin);
  const place = await lookup(pin);
  if (place && !place.found) {
    return res.json({ pincode: pin, serviceable: false, message: 'We could not find this PIN code. Please check it.' });
  }
  const options = deliveryOptions(pin);
  res.set('Cache-Control', 'public, max-age=3600');
  res.json({
    pincode: pin,
    serviceable: true,
    verified: Boolean(place),
    city: place?.city || '',
    state: place?.state || '',
    areas: place?.areas || [],
    estimatedDays: options.standard.maxDays,
    estimatedDate: options.standard.to,
    standard: options.standard,
    express: options.express,
    remote: options.remote,
    codAvailable: options.codAvailable,
  });
};

module.exports = { checkDelivery };
