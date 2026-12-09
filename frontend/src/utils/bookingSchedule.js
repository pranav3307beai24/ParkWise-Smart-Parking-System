const KOLKATA = 'Asia/Kolkata';
const HOUR_MS = 60 * 60 * 1000;

export function todayInKolkata(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: KOLKATA,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now).map(({ type, value }) => [type, value])
  );
  return parts.year + '-' + parts.month + '-' + parts.day;
}

export function formatBookingTime(value) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: KOLKATA,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(value)) + ' IST';
}

export function getBookingWindow(parkingDate, parkingStartTime, durationHours) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(parkingDate) ||
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(parkingStartTime) ||
    !Number.isInteger(durationHours) || durationHours < 1 || durationHours > 24
  ) return null;

  // Interpret the wall-clock selection with the same offset as the booking API.
  const startTime = Date.parse(parkingDate + 'T' + parkingStartTime + ':00+05:30');
  const calendarDate = Date.parse(parkingDate + 'T00:00:00Z');
  if (!Number.isFinite(startTime) || !Number.isFinite(calendarDate) ||
      new Date(calendarDate).toISOString().slice(0, 10) !== parkingDate) return null;

  return {
    params: { parkingDate, parkingStartTime, durationHours },
    startTime,
    endTime: startTime + durationHours * HOUR_MS,
  };
}

export function estimateBookingPaise(slot, durationHours) {
  return slot ? slot.pricePerHourPaise * durationHours : 0;
}

export async function fetchBookingAvailability(locations, locationId, params, vehicleFilter, signal) {
  const [slotResponse, recommendationResponse] = await Promise.all([
    locations.getSlots(locationId, params, signal),
    locations.getRecommendations(locationId, {
      ...params,
      ...(vehicleFilter !== 'all' && { vehicleType: vehicleFilter }),
    }, signal).catch(() => ({ recommendations: [] })),
  ]);
  // A response can arrive after a selection changes even when the request was aborted.
  signal.throwIfAborted();
  return {
    slots: slotResponse.slots || [],
    locationStatus: slotResponse.locationStatus,
    recommendations: recommendationResponse.recommendations || [],
  };
}

export function bookingFailure(error, scheduled) {
  if (scheduled && error?.status === 503) {
    return {
      message: 'Scheduled booking is temporarily unavailable. Please try again later.',
      uncertain: error.code !== 'TRANSACTIONS_REQUIRED',
      refresh: false,
      clearSlot: false,
    };
  }
  if (error?.status === 409 && (!error.code || ['HTTP_409', 'SLOT_UNAVAILABLE', 'SLOT_NOT_ENABLED'].includes(error.code))) {
    return {
      message: scheduled
        ? 'That slot is no longer available for the selected time. Please choose another slot.'
        : 'That slot is no longer available. Please choose another slot.',
      uncertain: false,
      refresh: true,
      clearSlot: true,
    };
  }
  const uncertain = error?.isNetwork || error?.status >= 500;
  return {
    message: uncertain
      ? 'Network/server timeout while booking. Click "Retry Safe Booking" to prevent duplicate booking.'
      : error?.message || 'Booking failed.',
    uncertain,
    refresh: !uncertain,
    clearSlot: false,
  };
}
