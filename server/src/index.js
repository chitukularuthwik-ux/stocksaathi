import app from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';

const fail = (error) => {
  console.error('Server failed to start:', error.message);
  process.exit(1);
};

const startServer = async () => {
  await connectDB();

  app.listen(env.port, (error) => {
    if (error) fail(error);
    console.log(`StockSaathi server running at http://localhost:${env.port}`);
  });
};

startServer().catch(fail);
