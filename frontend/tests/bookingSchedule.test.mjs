import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { api } from '../src/services/api.js';
import {
  bookingFailure,
  estimateBookingPaise,
  fetchBookingAvailability,
  formatBookingTime,
  getBookingWindow,
  todayInKolkata,
} from '../src/utils/bookingSchedule.js';

const date = '2090-01-02';
const pathToFrontend = fileURLToPath(new URL('../', import.meta.url));

test('React renders the immediate mode and all scheduled controls with a whole-hour selector', async () => {
  const bundle = await build({
    absWorkingDir: pathToFrontend,
    stdin: {
      contents: `
        import React from 'react';
        import { renderToStaticMarkup } from 'react-dom/server';
        import BookingTimeFields from './src/components/BookingTimeFields.jsx';
        export const render = (props) => renderToStaticMarkup(React.createElement(BookingTimeFields, props));
      `,
      resolveDir: pathToFrontend,
    },
    jsx: 'automatic',
    platform: 'node',
    format: 'cjs',
    bundle: true,
    write: false,
  });
  const { createRequire } = await import('node:module');
  const module = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(
    createRequire(import.meta.url), module, module.exports
  );
  const base = { durationHours: 2, parkingDate: date, parkingStartTime: '23:30' };
  const now = module.exports.render(base);
  assert.match(now, /Start now/);
  assert.doesNotMatch(now, /type="date"/);
  const scheduled = module.exports.render({
    ...base,
    scheduled: true,
    endTime: getBookingWindow(date, '23:30', 2).endTime,
  });
  assert.match(scheduled, /type="date"[^>]*value="2090-01-02"/);
  assert.match(scheduled, /type="time"[^>]*value="23:30"/);
  assert.match(scheduled, /<option value="2" selected="">2 hours/);
  assert.match(scheduled, /<option value="24">24 hours/);
  assert.doesNotMatch(scheduled, /25 hours/);
  assert.match(scheduled, /<output[^>]*>.*3 Jan 2090.*01:30 IST/);
});

test('End time crosses midnight in IST and the estimate updates with duration and slot rate', () => {
  const booking = getBookingWindow(date, '23:30', 2);
  assert.equal(new Date(booking.endTime).toISOString(), '2090-01-02T20:00:00.000Z');
  assert.match(formatBookingTime(booking.endTime), /3 Jan 2090.*01:30 IST/);
  assert.equal(todayInKolkata(new Date('2090-01-02T20:00:00Z')), '2090-01-03');
  assert.equal(getBookingWindow('2090-02-30', '10:00', 2), null);
  assert.equal(getBookingWindow(date, '10:00', 2.5), null);
  assert.equal(estimateBookingPaise({ pricePerHourPaise: 5500 }, 2), 11000);
  assert.equal(estimateBookingPaise({ pricePerHourPaise: 5500 }, 3), 16500);
  assert.equal(estimateBookingPaise({ pricePerHourPaise: 6000 }, 3), 18000);
});

test('Availability and recommendations send every new selection using the API field names', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ slots: [], recommendations: [] }));
  const location = new URL('http://localhost/booking/lot');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location } });
  t.after(() => { delete globalThis.window; });
  const signal = new AbortController().signal;

  for (const [day, time, hours] of [
    [date, '10:00', 2],
    ['2090-01-03', '10:00', 2],
    ['2090-01-03', '11:00', 2],
    ['2090-01-03', '11:00', 4],
  ]) {
    await fetchBookingAvailability(api.locations, 'lot', getBookingWindow(day, time, hours).params, 'car', signal);
  }
  const calls = fetch.mock.calls;
  assert.equal(calls.length, 8);
  for (let i = 0; i < calls.length; i += 2) {
    const [slotCall, recommendationCall] = calls.slice(i, i + 2);
    const slots = new URL(slotCall.arguments[0]);
    const recommendations = new URL(recommendationCall.arguments[0]);
    assert.equal(slots.pathname, '/api/locations/lot/slots');
    assert.equal(recommendations.pathname, '/api/locations/lot/recommendations');
    assert.equal(slots.searchParams.size, 3);
    assert.equal(recommendations.searchParams.get('vehicleType'), 'car');
    recommendations.searchParams.delete('vehicleType');
    assert.equal(slots.searchParams.toString(), recommendations.searchParams.toString());
    assert.equal(slotCall.arguments[1].signal, signal);
  }
  assert.equal(new URL(calls[2].arguments[0]).searchParams.get('parkingDate'), '2090-01-03');
  assert.equal(new URL(calls[4].arguments[0]).searchParams.get('parkingStartTime'), '11:00');
  assert.equal(new URL(calls[6].arguments[0]).searchParams.get('durationHours'), '4');
});

test('A superseded response is discarded even when the original requests resolve last', async () => {
  let resolveOldSlots;
  let resolveOldRecommendations;
  const controller = new AbortController();
  const locations = {
    getSlots: (_location, params) => params.parkingStartTime === '10:00'
      ? new Promise((resolve) => { resolveOldSlots = resolve; })
      : Promise.resolve({ slots: ['latest slot'] }),
    getRecommendations: (_location, params) => params.parkingStartTime === '10:00'
      ? new Promise((resolve) => { resolveOldRecommendations = resolve; })
      : Promise.resolve({ recommendations: ['latest recommendation'] }),
  };
  const old = fetchBookingAvailability(locations, 'lot', getBookingWindow(date, '10:00', 2).params, 'all', controller.signal);
  const discarded = assert.rejects(old, { name: 'AbortError' });
  controller.abort();
  const current = await fetchBookingAvailability(
    locations, 'lot', getBookingWindow(date, '11:00', 2).params, 'all', new AbortController().signal
  );
  resolveOldSlots({ slots: ['stale slot'] });
  resolveOldRecommendations({ recommendations: ['stale recommendation'] });
  await discarded;
  assert.deepEqual(current.slots, ['latest slot']);
  assert.deepEqual(current.recommendations, ['latest recommendation']);
});

test('A slot conflict calls for refreshing availability and clearing only the slot selection', () => {
  const failure = bookingFailure({ status: 409, code: 'SLOT_UNAVAILABLE' }, true);
  assert.match(failure.message, /no longer available for the selected time/);
  assert.equal(failure.refresh, true);
  assert.equal(failure.clearSlot, true);
  assert.equal(failure.uncertain, false);
});

test('A scheduled 503 explains the outage and an ambiguous 503 retains the same-attempt retry path', () => {
  const unavailable = bookingFailure({ status: 503, code: 'TRANSACTIONS_REQUIRED' }, true);
  assert.match(unavailable.message, /Scheduled booking is temporarily unavailable/);
  assert.equal(unavailable.refresh, false);
  assert.equal(unavailable.clearSlot, false);
  assert.equal(unavailable.uncertain, false);
  assert.equal(bookingFailure({ status: 503, code: 'HTTP_503' }, true).uncertain, true);
});
