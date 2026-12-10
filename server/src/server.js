/* eslint-disable no-console */
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const createApp = require('./app');
const { startOverdueJob } = require('./jobs/overdue.job');

async function main() {
  await connectDB(env.MONGODB_URI);
  console.log('MongoDB connected');

  const job = startOverdueJob();
  const server = createApp().listen(env.PORT, () => {
    console.log(`ClearAuth API on http://localhost:${env.PORT}/api`);
  });

  // Graceful shutdown: stop taking requests, stop the job, close the DB.
  const shutdown = async (signal) => {
    console.log(`${signal} received, shutting down`);
    job.stop();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});
