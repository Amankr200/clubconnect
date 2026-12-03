const path    = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors    = require('cors');
const fs      = require('fs');
const db      = require('./db');

const authRoutes = require('./routes/auth');
const venueBookingRoutes = require('./routes/venueBookings');
const venueRoutes = require('./routes/venues');
const societyRoutes = require('./routes/societies');
const storyRoutes = require('./routes/stories');
const bugRoutes = require('./routes/bugs');
const adminRoutes = require('./routes/admin');
const eventRegistrationRoutes = require('./routes/eventRegistrations');
const eventPassRoutes = require('./routes/eventPasses');
const attendanceRoutes = require('./routes/attendance');
const eventFeedbackRoutes = require('./routes/eventFeedbacks');
const certificateRoutes = require('./routes/certificates');
const certificateModel = require('./models/certificateModel');
const trustedDeviceRoutes = require('./routes/trustedDevices');

const app  = express();
const PORT = process.env.PORT || 5001;

const frontendDistPath = path.resolve(__dirname, '..', 'dist');
const frontendIndexPath = path.join(frontendDistPath, 'index.html');
const hasFrontendBuild = fs.existsSync(frontendIndexPath);

/* ─── Middleware ─────────────────────────────────────────── */
app.use(cors({
  origin: [
    'http://localhost:5173', 
    'http://127.0.0.1:5173',
    process.env.FRONTEND_URL
  ].filter(Boolean),
  credentials: true,
}));
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ limit: '15mb', extended: true }));

if (hasFrontendBuild) {
  app.use(express.static(frontendDistPath));
}

/* ─── Routes ─────────────────────────────────────────────── */
app.use('/api/auth', authRoutes);
app.use('/api/venue-bookings', venueBookingRoutes);
app.use('/api/venues', venueRoutes);
app.use('/api/societies', societyRoutes);
app.use('/api/stories', storyRoutes);
app.use('/api/bugs', bugRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', eventRegistrationRoutes);
app.use('/api', eventPassRoutes);
app.use('/api', trustedDeviceRoutes);
app.use('/api', attendanceRoutes);
app.use('/api/certificates', certificateRoutes);
app.use('/api', eventFeedbackRoutes);

// Health check
app.get('/api/health', (_req, res) => res.json({ status: 'ok', timestamp: new Date() }));

app.get(/^(?!\/api).*/, (req, res, next) => {
  if (!hasFrontendBuild) {
    return next();
  }

  return res.sendFile(frontendIndexPath);
});

/* ─── DB + Server Start ───────────────────────────────────── */
db.initDb()
  .then(() => {
    console.log('✅ PostgreSQL / Neon DB connected and schema verified');
    certificateModel.startCertificateWorker();
    app.listen(PORT, () => {
      console.log(`🚀 ClubConnect API running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('❌ Database connection / schema error:', err.message);
    process.exit(1);
  });
