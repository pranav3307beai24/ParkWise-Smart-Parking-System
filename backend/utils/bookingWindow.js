'use strict';

const BLOCKING_BOOKING_STATUSES = ['active', 'scheduled'];
const HOUR_MS = 60 * 60 * 1000;
// Asia/Kolkata uses UTC+05:30 for the present and future booking dates we accept.
const KOLKATA_OFFSET_MS = 330 * 60 * 1000;

function bookingWindowError(message) {
  return Object.assign(new Error(message), { statusCode: 400, code: 'INVALID_BOOKING_WINDOW' });
}

function parseBookingWindow({ parkingDate, parkingStartTime, durationHours }) {
  if (parkingDate === undefined && parkingStartTime === undefined) return null;
  if (
    typeof parkingDate !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(parkingDate) ||
    typeof parkingStartTime !== 'string' ||
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(parkingStartTime)
  ) {
    throw bookingWindowError('Provide parkingDate (YYYY-MM-DD) and parkingStartTime (HH:mm) in Asia/Kolkata.');
  }

  const localTime = parkingDate + 'T' + parkingStartTime;
  const wallClock = new Date(localTime + ':00.000Z');
  if (!Number.isFinite(wallClock.getTime()) || wallClock.toISOString().slice(0, 16) !== localTime) {
    throw bookingWindowError('Parking date must be a valid calendar date.');
  }
  const hours = Number(durationHours);
  if (!['number', 'string'].includes(typeof durationHours) || !Number.isInteger(hours) || hours < 1 || hours > 24) {
    throw bookingWindowError('durationHours must be an integer between 1 and 24.');
  }

  const startTime = new Date(wallClock.getTime() - KOLKATA_OFFSET_MS);
  const endTime = new Date(startTime.getTime() + hours * HOUR_MS);
  return { startTime, endTime };
}

function requireFutureWindow(window, now = new Date()) {
  if (window && window.startTime <= now) {
    throw bookingWindowError('Parking start time must be in the future.');
  }
}

function overlapFilter({ startTime, endTime }) {
  return {
    status: { $in: BLOCKING_BOOKING_STATUSES },
    startTime: { $lt: endTime },
    endTime: { $gt: startTime },
  };
}

module.exports = { BLOCKING_BOOKING_STATUSES, parseBookingWindow, requireFutureWindow, overlapFilter };
