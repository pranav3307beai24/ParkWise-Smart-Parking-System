'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const dotenv = require('dotenv');

// Load the application modules without importing .env into this test process.
const skipDotenv = test.mock.method(dotenv, 'config', () => ({}));
const { runWithTransaction } = require('../backend/config/db');
const { Booking, ParkingLocation, ParkingSlot } = require('../backend/models');
const { createBooking } = require('../backend/services/bookingService');
const { adminUpdateLocation } = require('../backend/controllers/locationController');
skipDotenv.mock.restore();

test('A required transaction never calls the fallback callback', async (t) => {
  const work = t.mock.fn();
  await assert.rejects(runWithTransaction(work, { required: true }), {
    statusCode: 503, code: 'TRANSACTIONS_REQUIRED',
  });
  assert.equal(work.mock.callCount(), 0);
});

test('Immediate and scheduled booking writers both fail closed without a transaction', async (t) => {
  const locationId = '507f1f77bcf86cd799439011';
  t.mock.method(Booking, 'findOne', () => ({ lean: async () => null }));
  t.mock.method(Booking, 'find', () => ({
    select() { return this; },
    limit() { return this; },
    lean: async () => [],
  }));
  t.mock.method(ParkingLocation, 'findById', () => ({ lean: async () => ({ _id: locationId, status: 'active' }) }));
  t.mock.method(ParkingSlot, 'findOne', () => ({ lean: async () => ({ serviceStatus: 'enabled', vehicleType: 'car' }) }));
  const locationWrite = t.mock.method(ParkingLocation, 'findOneAndUpdate', () => assert.fail('unexpected location write'));
  const slotWrite = t.mock.method(ParkingSlot, 'findOneAndUpdate', () => assert.fail('unexpected slot write'));
  const bookingWrite = t.mock.method(Booking, 'create', () => assert.fail('unexpected booking write'));

  const parkingDate = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
  for (const schedule of [{}, { parkingDate, parkingStartTime: '10:00' }]) {
    await assert.rejects(createBooking({
      userId: '507f1f77bcf86cd799439012',
      locationId,
      slotId: '507f1f77bcf86cd799439013',
      vehicleNumber: 'DL01AB1234',
      vehicleType: 'car',
      durationHours: 1,
      requestId: randomUUID(),
      ...schedule,
    }), { statusCode: 503, code: 'TRANSACTIONS_REQUIRED' });
  }
  for (const write of [locationWrite, slotWrite, bookingWrite]) {
    assert.equal(write.mock.callCount(), 0);
  }
});

test('Archive and close reject before a location write when transactions are unavailable', async (t) => {
  const locationId = '507f1f77bcf86cd799439011';
  const storedLocation = { _id: locationId, status: 'active', name: 'Original' };
  t.mock.method(ParkingLocation, 'findById', async () => ({ ...storedLocation }));
  const write = t.mock.method(ParkingLocation, 'findOneAndUpdate', () => assert.fail('unexpected location write'));

  for (const status of ['archived', 'closed']) {
    const res = {
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await adminUpdateLocation({ params: { locationId }, body: { status, name: 'Rejected' } }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.code, 'TRANSACTIONS_REQUIRED');
  }
  assert.equal(write.mock.callCount(), 0);
  assert.equal(storedLocation.status, 'active');
  assert.equal(storedLocation.name, 'Original');
});
