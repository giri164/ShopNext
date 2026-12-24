/**
 * MongoDB connection.
 * The server will not start without a database, so a connection failure is
 * fatal. Timeouts come from MONGO_SERVER_SELECTION_TIMEOUT_MS and
 * MONGO_SOCKET_TIMEOUT_MS so a slow Atlas cluster fails fast instead of hanging.
 */
const mongoose = require('mongoose');

// Connect once and log a short message. The connection string is never printed.
const connectDB = async () => {
  try {
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured');
    const conn = await mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: Number(process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS || 10000),
      socketTimeoutMS: Number(process.env.MONGO_SOCKET_TIMEOUT_MS || 45000),
    });
    console.log('MongoDB connected');
    return conn;
  } catch (err) {
    console.error('MongoDB connection failed');
    throw err;
  }
};

module.exports = connectDB;
