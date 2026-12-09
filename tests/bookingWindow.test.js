'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseBookingWindow, requireFutureWindow, overlapFilter } = require('../backend/utils/bookingWindow');

const valid = { parkingDate: '2030-01-02', parkingStartTime: '01:30', durationHours: 2 };

test('Kolkata wall time converts to UTC across a calendar date boundary', () => {
  const { startTime, endTime } = parseBookingWindow(valid);
  assert.equal(startTime.toISOString(), '2030-01-01T20:00:00.000Z');
  assert.equal(endTime.toISOString(), '2030-01-01T22:00:00.000Z');
});

test('Duration-only requests have no scheduled window', () => {
  assert.equal(parseBookingWindow({ durationHours: 2 }), null);
});

test('Invalid dates, times, incomplete windows, and invalid durations fail validation', () => {
  for (const overrides of [
    { parkingDate: '2030-02-29' },
    { parkingDate: undefined },
    { parkingStartTime: undefined },
    { parkingStartTime: '24:00' },
    { durationHours: undefined },
    { durationHours: 1.5 },
    { durationHours: 25 },
  ]) {
    assert.throws(() => parseBookingWindow({ ...valid, ...overrides }), { code: 'INVALID_BOOKING_WINDOW' });
  }
});

test('The start must be after the supplied server clock', () => {
  const window = parseBookingWindow(valid);
  assert.throws(() => requireFutureWindow(window, window.startTime), { code: 'INVALID_BOOKING_WINDOW' });
  assert.doesNotThrow(() => requireFutureWindow(window, new Date(window.startTime.getTime() - 1)));
});

test('The overlap query uses strict boundaries and only blocking statuses', () => {
  const window = parseBookingWindow(valid);
  assert.deepEqual(overlapFilter(window), {
    status: { $in: ['active', 'scheduled'] },
    startTime: { $lt: window.endTime },
    endTime: { $gt: window.startTime },
  });
});
