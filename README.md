# 🔍 Uniswap V3 Mempool Monitor

A comprehensive mempool monitoring and research tool that detects potentially impactful Uniswap V3 swaps and creates alerts for human review. This tool is designed exclusively for research and defensive purposes.

## ⚠️ IMPORTANT SAFETY NOTICE

**🔒 RESEARCH MODE ONLY**

This tool is designed exclusively for research, analysis, and defensive purposes. It:
- ✅ **DOES** monitor and analyze mempool transactions
- ✅ **DOES** detect large swaps and generate alerts
- ✅ **DOES** provide data for research and compliance
- ❌ **DOES NOT** submit any transactions to the blockchain
- ❌ **DOES NOT** perform frontrunning or sandwich attacks
- ❌ **DOES NOT** extract value from detected opportunities

## 🚀 Features

### Core Monitoring
- **Real-time Mempool Monitoring**: WebSocket connection to Ethereum nodes
- **Uniswap V3 Transaction Decoding**: Comprehensive parsing of swap functions
- **USD Value Estimation**: Integration with CoinGecko API for price data
- **Configurable Thresholds**: Alert on swaps above specified USD amounts
- **Multi-hop Swap Support**: Handles complex routing paths

### Alerting System
- **Multiple Notification Channels**: Webhook, Discord, Slack integration
- **Rate Limiting**: Prevents alert spam
- **Rich Alert Data**: Detailed transaction information and context
- **Compliance Logging**: Audit trail for all detected activities

### Data Storage & Analysis
- **SQLite Database**: Persistent storage of transaction data
- **Historical Analysis**: Track patterns and trends over time
- **Export Functionality**: Compliance-ready data exports
- **Statistics Dashboard**: Real-time monitoring statistics

### Safety & Compliance
- **Research Mode Enforcement**: Hard-coded safety checks
- **Compliance Logging**: Detailed audit trails
- **No Transaction Submission**: Architecture prevents any blockchain writes
- **Transparent Operation**: All activities logged and auditable

## 📋 Requirements

- **Node.js**: Version 18 or higher
- **Ethereum Node Access**: WebSocket endpoint (Alchemy, Infura, or private node)
- **CoinGecko API Key**: For price data (optional but recommended)
- **Docker**: For containerized deployment (optional)

## 🛠️ Installation

### Option 1: Direct Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd uniswap-mempool-monitor
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

4. **Start the monitor**
   ```bash
   npm start
   ```

### Option 2: Docker Deployment

1. **Clone and configure**
   ```bash
   git clone <repository-url>
   cd uniswap-mempool-monitor
   cp .env.example .env
   # Edit .env with your configuration
   ```

2. **Build and run with Docker Compose**
   ```bash
   docker-compose up -d
   ```

3. **View logs**
   ```bash
   docker-compose logs -f mempool-monitor
   ```

## ⚙️ Configuration

### Required Configuration

Create a `.env` file based on `.env.example`:

```bash
# Ethereum Node Configuration (REQUIRED)
ETHEREUM_WS_URL=wss://eth-mainnet.g.alchemy.com/v2/YOUR_API_KEY
ETHEREUM_HTTP_URL=https://eth-mainnet.g.alchemy.com/v2/YOUR_API_KEY

# Monitoring Configuration
USD_THRESHOLD=5000
PRICE_API_KEY=your-coingecko-api-key

# Alerting Configuration (Optional)
DISCORD_WEBHOOK_URL=https://discord.com/api/webhooks/...
SLACK_WEBHOOK_URL=https://hooks.slack.com/services/...
WEBHOOK_URL=https://your-webhook-endpoint.com/alerts
```

### Configuration Options

| Variable | Description | Default | Required |
|----------|-------------|---------|----------|
| `ETHEREUM_WS_URL` | WebSocket URL for Ethereum node | - | ✅ |
| `ETHEREUM_HTTP_URL` | HTTP URL for Ethereum node | - | ✅ |
| `USD_THRESHOLD` | Minimum USD value for alerts | 5000 | ❌ |
| `PRICE_API_KEY` | CoinGecko API key | - | ❌ |
| `DISCORD_WEBHOOK_URL` | Discord webhook for alerts | - | ❌ |
| `SLACK_WEBHOOK_URL` | Slack webhook for alerts | - | ❌ |
| `WEBHOOK_URL` | Generic webhook for alerts | - | ❌ |
| `ENABLE_DASHBOARD` | Enable web dashboard | true | ❌ |
| `PORT` | Dashboard server port | 3000 | ❌ |
| `LOG_LEVEL` | Logging level | info | ❌ |

### Safety Configuration (DO NOT MODIFY)

These settings are hard-coded for safety and should never be changed:

```bash
RESEARCH_MODE_ONLY=true
ENABLE_COMPLIANCE_LOGGING=true
```

## 📊 Dashboard

When `ENABLE_DASHBOARD=true`, access the web dashboard at:
- **URL**: `http://localhost:3000`
- **Health Check**: `http://localhost:3000/health`

### API Endpoints

| Endpoint | Description |
|----------|-------------|
| `/api/stats` | Real-time monitoring statistics |
| `/api/transactions` | Recent transaction data |
| `/api/large-swaps` | Large swaps above threshold |
| `/api/alert-stats` | Alert statistics and trends |
| `/api/prices` | Current token price data |
| `/api/export-alerts` | Export alerts for compliance |
| `/health` | System health check |

## 🔧 Usage Examples

### Basic Monitoring
```bash
# Start with default configuration
npm start

# Start with custom threshold
USD_THRESHOLD=10000 npm start

# Start with debug logging
LOG_LEVEL=debug npm start
```

### Docker Usage
```bash
# Start in background
docker-compose up -d

# View real-time logs
docker-compose logs -f

# Stop the monitor
docker-compose down

# Rebuild after changes
docker-compose up --build -d
```

### API Usage
```bash
# Get current statistics
curl http://localhost:3000/api/stats

# Get recent large swaps
curl "http://localhost:3000/api/large-swaps?limit=10"

# Export alerts for compliance
curl "http://localhost:3000/api/export-alerts?startDate=2024-01-01&endDate=2024-01-31"
```

## 📁 Project Structure

```
uniswap-mempool-monitor/
├── src/
│   ├── config/           # Configuration management
│   ├── database/         # SQLite database layer
│   ├── services/         # Core services
│   │   ├── mempoolMonitor.js      # Main monitoring service
│   │   ├── transactionDecoder.js  # Uniswap V3 decoder
│   │   ├── priceService.js        # Price data service
│   │   └── alertService.js        # Alert management
│   ├── utils/            # Utilities and helpers
│   └── index.js          # Application entry point
├── data/                 # Database storage
├── logs/                 # Log files
├── Dockerfile           # Docker configuration
├── docker-compose.yml   # Docker Compose setup
└── README.md           # This file
```

## 🔍 How It Works

1. **Connection**: Establishes WebSocket connection to Ethereum node
2. **Subscription**: Subscribes to pending transaction stream
3. **Filtering**: Identifies Uniswap V3 transactions by function signatures
4. **Decoding**: Parses transaction data to extract swap details
5. **Valuation**: Estimates USD value using current token prices
6. **Alerting**: Generates alerts for swaps above threshold
7. **Storage**: Persists data for analysis and compliance
8. **Reporting**: Provides dashboard and API access to data

## 🛡️ Security & Compliance

### Safety Measures
- **Research Mode Enforcement**: Hard-coded safety checks prevent transaction submission
- **Read-Only Operations**: No private keys or transaction signing capabilities
- **Compliance Logging**: All activities logged with timestamps and context
- **Audit Trail**: Complete record of all detected transactions and alerts

### Data Privacy
- **No Personal Data**: Only public blockchain transaction data is processed
- **Local Storage**: All data stored locally in SQLite database
- **Optional Sharing**: Webhook/alert data only sent if explicitly configured

### Compliance Features
- **Export Functionality**: Generate compliance reports for any date range
- **Audit Logs**: Separate compliance log file with detailed metadata
- **Transparent Operation**: All source code available for review
- **No Value Extraction**: Tool cannot and does not extract value from opportunities

## 🚨 Troubleshooting

### Common Issues

**WebSocket Connection Fails**
```bash
# Check your node URL and API key
curl -X POST -H "Content-Type: application/json" \
  --data '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}' \
  $ETHEREUM_HTTP_URL
```

**Price Data Not Loading**
```bash
# Verify CoinGecko API access
curl "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd"
```

**Database Issues**
```bash
# Check database permissions
ls -la data/
# Recreate database
rm data/mempool.db
npm start
```

**High Memory Usage**
- Reduce `PRICE_UPDATE_INTERVAL` to decrease API calls
- Lower `USD_THRESHOLD` to reduce processing load
- Check for memory leaks in logs

### Logs and Debugging

```bash
# View application logs
tail -f logs/mempool-monitor.log

# View compliance logs
tail -f logs/mempool-monitor-compliance.log

# Enable debug logging
LOG_LEVEL=debug npm start
```

## 📈 Performance Considerations

### Recommended Settings
- **USD Threshold**: Start with $5,000+ to avoid noise
- **Price Update Interval**: 30 seconds (default) balances accuracy and API limits
- **Log Level**: Use 'info' in production, 'debug' for troubleshooting

### Scaling
- **Database**: SQLite suitable for moderate loads; consider PostgreSQL for high volume
- **Alerting**: Rate limiting prevents spam; adjust cooldown as needed
- **Processing**: Queue system handles transaction bursts automatically

## 🤝 Contributing

This tool is designed for research and defensive purposes only. Contributions should maintain this focus and include:

1. **Safety First**: All changes must preserve research-only mode
2. **Documentation**: Update README and code comments
3. **Testing**: Verify functionality without mainnet transactions
4. **Compliance**: Maintain audit trail and logging capabilities

## 📄 License

MIT License - See LICENSE file for details

## ⚠️ Disclaimer

This software is provided for research and educational purposes only. Users are responsible for:
- Complying with all applicable laws and regulations
- Using the tool only for legitimate research and defensive purposes
- Not using the tool for frontrunning, sandwich attacks, or value extraction
- Ensuring proper security of their Ethereum node access credentials

The authors and contributors are not responsible for any misuse of this tool or any consequences arising from its use.

---

**🔒 Remember: This tool is RESEARCH ONLY. It does not and will not submit transactions to the blockchain.**
