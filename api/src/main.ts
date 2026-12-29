import { createApp } from './app.js';
import { config } from './config.js';

const app = await createApp();
await app.listen(config.port);
console.log(`Solar Stay API đang chạy ở cổng ${config.port}`);
