const dns = require('dns');
const net = require('net');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');

// Prefer IPv4 and disable Happy Eyeballs to prevent Node fetch IPv6 connect timeouts to Google APIs
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

dotenv.config();

const { isAdminInitialized } = require('./config/firebaseAdmin');
const aiRoutes = require('./routes/aiRoutes');
const adminRoutes = require('./routes/adminRoutes');
const authRoutes = require('./routes/authRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, true); // Permissive fallback for local development origins
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '12mb' }));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'EcoLoop API',
    firebaseAdminReady: isAdminInitialized,
    geminiConfigured: Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here'
    ),
    timestamp: new Date().toISOString(),
  });
});

// EcoAssistant Gemini AI Routes
app.use('/api/ai', aiRoutes);

// Admin Governance Routes (User management)
app.use('/api/admin', adminRoutes);

// Cross-role Registration & Switching Routes
app.use('/api/auth', authRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('[Server Error]:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error',
  });
});

app.listen(PORT, () => {
  console.log(`EcoLoop server listening on http://localhost:${PORT}`);
});
