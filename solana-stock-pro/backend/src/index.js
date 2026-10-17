import { assertConfig, config } from './config.js';
import { createApp } from './app.js';

assertConfig();

const app = createApp();

app.listen(config.port, () => {
  console.log(`API SOLANA Stock Pro en http://localhost:${config.port}`);
});
