// server/scripts/lint.js — Check JavaScript syntax across all project files
'use strict';

const { execFileSync } = require('child_process');
const path = require('path');

const files = [
  'backend/app.js',
  'backend/server.js',
  'backend/config/env.js',
  'backend/config/db.js',
  'backend/utils/authUtils.js',
  'backend/middleware/auth.js',
  'backend/middleware/rateLimiter.js',
  'backend/controllers/authController.js',
  'backend/controllers/locationController.js',
  'backend/controllers/bookingController.js',
  'backend/controllers/vehicleController.js',
  'backend/routes/authRoutes.js',
  'backend/routes/locationRoutes.js',
  'backend/routes/adminRoutes.js',
  'backend/routes/bookingRoutes.js',
  'backend/routes/vehicleRoutes.js',
  'backend/services/bookingService.js',
  'backend/scripts/checkDb.js',
  'backend/scripts/seedDemo.js',
  'backend/scripts/createAdmin.js',
  'backend/scripts/devMern.js',
  'backend/scripts/lint.js',
  'backend/models/User.js',
  'backend/models/ParkingLocation.js',
  'backend/models/ParkingSlot.js',
  'backend/models/Booking.js',
  'backend/models/Vehicle.js',
  'backend/models/index.js',
  'tests/foundation.test.js',
  'tests/db.test.js',
  'tests/auth.test.js',
  'tests/integration.test.js',
  'tests/locations.test.js',
  'tests/bookings.test.js',
  'tests/apiClient.test.js',
  'tests/locationsFrontend.test.js',
  'tests/bookingFrontend.test.js',
  'tests/adminFrontend.test.js',
  'tests/stage11a.test.js',
  'tests/stage11b.test.js',
  'public/js/api.js',
  'public/js/storage.js',
  'public/js/auth.js',
  'public/js/login.js',
  'public/js/register.js',
  'public/js/dashboard.js',
  'public/js/booking.js',
  'public/js/history.js',
  'public/js/locations.js',
  'public/js/admin.js',
  'public/js/index.js',
];

const rootDir = path.resolve(__dirname, '../..');
let hasError = false;

for (const file of files) {
  const filePath = path.join(rootDir, file);
  try {
    execFileSync(process.execPath, ['--check', filePath], { stdio: 'pipe' });
  } catch (err) {
    console.error(`Syntax error in ${file}:\n`, err.stderr ? err.stderr.toString() : err.message);
    hasError = true;
  }
}

if (hasError) {
  process.exit(1);
}

console.log(`✅ All ${files.length} files passed syntax lint check.`);
