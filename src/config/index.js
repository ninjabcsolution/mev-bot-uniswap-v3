import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load environment variables
dotenv.config({ path: join(__dirname, '../../.env') });

export const config = {
  // Ethereum Node Configuration
  ethereum: {
    wsUrl: process.env.ETHEREUM_WS_URL || 'wss://eth-mainnet.g.alchemy.com/v2/your-api-key',
    httpUrl: process.env.ETHEREUM_HTTP_URL || 'https://eth-mainnet.g.alchemy.com/v2/your-api-key',
  },

  // Monitoring Configuration
  monitoring: {
    usdThreshold: parseFloat(process.env.USD_THRESHOLD) || 5000,
    priceUpdateInterval: parseInt(process.env.PRICE_UPDATE_INTERVAL) || 30000,
  },

  // Uniswap V3 Configuration
  uniswap: {
    v3Router: process.env.UNISWAP_V3_ROUTER_ADDRESS || '0xE592427A0AEce92De3Edee1F18E0157C05861564',
    v3Factory: process.env.UNISWAP_V3_FACTORY_ADDRESS || '0x1F98431c8aD98523631AE4a59f267346ea31F984',
    watchPools: process.env.WATCH_POOLS ? process.env.WATCH_POOLS.split(',').map(addr => addr.trim()) : [],
  },

  // Price API Configuration
  priceApi: {
    coinGeckoApiKey: process.env.PRICE_API_KEY,
    baseUrl: 'https://api.coingecko.com/api/v3',
  },

  // Alerting Configuration
  alerts: {
    webhookUrl: process.env.WEBHOOK_URL,
    discordWebhookUrl: process.env.DISCORD_WEBHOOK_URL,
    slackWebhookUrl: process.env.SLACK_WEBHOOK_URL,
  },

  // Database Configuration
  database: {
    path: process.env.DATABASE_PATH || './data/mempool.db',
  },

  // Server Configuration
  server: {
    port: parseInt(process.env.PORT) || 3000,
    enableDashboard: process.env.ENABLE_DASHBOARD === 'true',
  },

  // Logging Configuration
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    file: process.env.LOG_FILE || './logs/mempool-monitor.log',
  },

  // Safety Configuration
  safety: {
    researchModeOnly: process.env.RESEARCH_MODE_ONLY !== 'false',
    enableComplianceLogging: process.env.ENABLE_COMPLIANCE_LOGGING !== 'false',
  },
};

// Validation
if (!config.ethereum.wsUrl.startsWith('wss://')) {
  console.warn('Warning: ETHEREUM_WS_URL should be a WebSocket URL (wss://)');
}

if (config.safety.researchModeOnly) {
  console.log('🔒 RESEARCH MODE ENABLED - No transaction submission allowed');
}

export default config;
