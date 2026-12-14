import app from './app.js';
import { env } from './config/env.js';

app.listen(env.port, (error) => {
  if (error) throw error;
  console.log(`StockSaathi server running at http://localhost:${env.port}`);
});
