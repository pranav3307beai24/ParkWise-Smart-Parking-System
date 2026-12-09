import { formatBookingTime, todayInKolkata } from '../utils/bookingSchedule';

const HOURS = Array.from({ length: 24 }, (_, index) => index + 1);

export default function BookingTimeFields({
  scheduled, setScheduled, parkingDate, setParkingDate, parkingStartTime,
  setParkingStartTime, durationHours, setDurationHours, endTime, disabled,
}) {
  return (
    <div className="form-row-2">
      <div className="form-group">
        <label htmlFor="booking-time-mode">Parking Time</label>
        <select
          id="booking-time-mode"
          className="select"
          value={scheduled ? 'scheduled' : 'now'}
          onChange={(event) => setScheduled(event.target.value === 'scheduled')}
          disabled={disabled}
        >
          <option value="now">Start now</option>
          <option value="scheduled">Schedule for later</option>
        </select>
      </div>
      {scheduled && (
        <>
          <div className="form-group">
            <label htmlFor="parking-date">Parking Date (IST)</label>
            <input id="parking-date" className="input" type="date" min={todayInKolkata()} required
              value={parkingDate} onChange={(event) => setParkingDate(event.target.value)} disabled={disabled} />
          </div>
          <div className="form-group">
            <label htmlFor="parking-start-time">Start Time (IST)</label>
            <input id="parking-start-time" className="input" type="time" step={60} required
              value={parkingStartTime} onChange={(event) => setParkingStartTime(event.target.value)} disabled={disabled} />
          </div>
        </>
      )}
      <div className="form-group">
        <label htmlFor="booking-duration">Duration (Hours, 1–24)</label>
        <select id="booking-duration" className="select" value={durationHours}
          onChange={(event) => setDurationHours(Number(event.target.value))} disabled={disabled}>
          {HOURS.map((hours) => <option key={hours} value={hours}>{hours} {hours === 1 ? 'hour' : 'hours'}</option>)}
        </select>
      </div>
      {scheduled && endTime != null && (
        <p className="muted">Ends <output htmlFor="parking-date parking-start-time booking-duration">{formatBookingTime(endTime)}</output></p>
      )}
    </div>
  );
}
