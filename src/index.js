import { config } from './config/index.js';
import { logger } from './utils/logger.js';
import MempoolMonitor from './services/mempoolMonitor.js';
import express from 'express';

class Application {
  constructor() {
    this.monitor = null;
    this.server = null;
    this.app = null;
  }

  async start() {
    try {
      // Display startup banner
      this.displayBanner();

      // Initialize and start mempool monitor
      this.monitor = new MempoolMonitor();
      await this.monitor.initialize();
      
      // Setup graceful shutdown
      this.monitor.setupGracefulShutdown();
      
      // Start dashboard server if enabled
      if (config.server.enableDashboard) {
        await this.startDashboardServer();
      }
      
      // Start monitoring
      await this.monitor.start();
      
      logger.info('🎉 Application started successfully');
      
    } catch (error) {
      logger.error('Failed to start application', { error: error.message });
      process.exit(1);
    }
  }

  displayBanner() {
    const banner = `
╔══════════════════════════════════════════════════════════════╗
║                                                              ║
║           🔍 UNISWAP V3 MEMPOOL MONITOR                      ║
║                                                              ║
║           🔒 RESEARCH MODE ONLY                              ║
║           📊 Large Swap Detection & Analysis                 ║
║           🚫 No Transaction Submission                       ║
║                                                              ║
╚══════════════════════════════════════════════════════════════╝

Configuration:
• USD Threshold: $${config.monitoring.usdThreshold.toLocaleString()}
• WebSocket URL: ${config.ethereum.wsUrl}
• Dashboard: ${config.server.enableDashboard ? `http://localhost:${config.server.port}` : 'Disabled'}
• Research Mode: ${config.safety.researchModeOnly ? '✅ ENABLED' : '❌ DISABLED'}
• Compliance Logging: ${config.safety.enableComplianceLogging ? '✅ ENABLED' : '❌ DISABLED'}

⚠️  IMPORTANT: This tool is for research and defensive purposes only.
    It does not and will not submit any transactions to the blockchain.
`;

    console.log(banner);
    
    // Additional safety warning
    if (!config.safety.researchModeOnly) {
      console.log('🚨 CRITICAL: Research mode is disabled! This is unsafe!');
      process.exit(1);
    }
  }

  async startDashboardServer() {
    try {
      this.app = express();
      
      // Middleware
      this.app.use(express.json());
      this.app.use(express.static('public'));
      
      // CORS for development
      this.app.use((req, res, next) => {
        res.header('Access-Control-Allow-Origin', '*');
        res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
        next();
      });

      // Routes
      this.setupRoutes();

      // Start server
      this.server = this.app.listen(config.server.port, () => {
        logger.info(`📊 Dashboard server started on port ${config.server.port}`);
      });

    } catch (error) {
      logger.error('Failed to start dashboard server', { error: error.message });
      throw error;
    }
  }

  setupRoutes() {
    // Health check
    this.app.get('/health', (req, res) => {
      const stats = this.monitor.getStats();
      res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: stats.uptime,
        connected: stats.isConnected,
        mode: 'RESEARCH_ONLY'
      });
    });

    // Statistics endpoint
    this.app.get('/api/stats', (req, res) => {
      try {
        const stats = this.monitor.getStats();
        res.json({
          ...stats,
          mode: 'RESEARCH_ONLY',
          compliance: {
            researchMode: config.safety.researchModeOnly,
            complianceLogging: config.safety.enableComplianceLogging,
            purpose: 'Detection and analysis only'
          }
        });
      } catch (error) {
        logger.error('Error getting stats', { error: error.message });
        res.status(500).json({ error: 'Failed to get statistics' });
      }
    });

    // Recent transactions
    this.app.get('/api/transactions', async (req, res) => {
      try {
        const limit = parseInt(req.query.limit) || 50;
        const offset = parseInt(req.query.offset) || 0;
        
        const transactions = await this.monitor.database.getTransactions(limit, offset);
        res.json({
          transactions,
          mode: 'RESEARCH_ONLY',
          disclaimer: 'Data for research and analysis purposes only'
        });
      } catch (error) {
        logger.error('Error getting transactions', { error: error.message });
        res.status(500).json({ error: 'Failed to get transactions' });
      }
    });

    // Large swaps
    this.app.get('/api/large-swaps', async (req, res) => {
      try {
        const minValue = parseFloat(req.query.minValue) || config.monitoring.usdThreshold;
        const limit = parseInt(req.query.limit) || 25;
        
        const largeSwaps = await this.monitor.database.getLargeSwaps(minValue, limit);
        res.json({
          largeSwaps,
          threshold: minValue,
          mode: 'RESEARCH_ONLY',
          disclaimer: 'Data for research and analysis purposes only'
        });
      } catch (error) {
        logger.error('Error getting large swaps', { error: error.message });
        res.status(500).json({ error: 'Failed to get large swaps' });
      }
    });

    // Alert statistics
    this.app.get('/api/alert-stats', async (req, res) => {
      try {
        const days = parseInt(req.query.days) || 7;
        const alertStats = await this.monitor.alertService.getAlertStats(days);
        
        res.json({
          ...alertStats,
          days,
          mode: 'RESEARCH_ONLY',
          disclaimer: 'Alert statistics for research purposes only'
        });
      } catch (error) {
        logger.error('Error getting alert stats', { error: error.message });
        res.status(500).json({ error: 'Failed to get alert statistics' });
      }
    });

    // Export alerts for compliance
    this.app.get('/api/export-alerts', async (req, res) => {
      try {
        const startDate = req.query.startDate;
        const endDate = req.query.endDate;
        
        if (!startDate || !endDate) {
          return res.status(400).json({ error: 'startDate and endDate are required' });
        }
        
        const exportData = await this.monitor.alertService.exportAlerts(startDate, endDate);
        
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="alerts-export-${startDate}-to-${endDate}.json"`);
        res.json(exportData);
        
      } catch (error) {
        logger.error('Error exporting alerts', { error: error.message });
        res.status(500).json({ error: 'Failed to export alerts' });
      }
    });

    // Price information
    this.app.get('/api/prices', (req, res) => {
      try {
        const prices = this.monitor.priceService.getAllPrices();
        const lastUpdate = this.monitor.priceService.getLastUpdateTime();
        const isStale = this.monitor.priceService.isStale();
        
        res.json({
          prices,
          lastUpdate: new Date(lastUpdate).toISOString(),
          isStale,
          supportedTokens: this.monitor.priceService.getSupportedTokens(),
          mode: 'RESEARCH_ONLY'
        });
      } catch (error) {
        logger.error('Error getting prices', { error: error.message });
        res.status(500).json({ error: 'Failed to get price information' });
      }
    });

    // Configuration info (safe subset)
    this.app.get('/api/config', (req, res) => {
      res.json({
        usdThreshold: config.monitoring.usdThreshold,
        priceUpdateInterval: config.monitoring.priceUpdateInterval,
        researchMode: config.safety.researchModeOnly,
        complianceLogging: config.safety.enableComplianceLogging,
        supportedRouters: [config.uniswap.v3Router],
        watchPools: config.uniswap.watchPools,
        mode: 'RESEARCH_ONLY',
        version: '1.0.0'
      });
    });

    // Simple dashboard HTML
    this.app.get('/', (req, res) => {
      res.send(`
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Uniswap V3 Mempool Monitor - Research Dashboard</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 20px; background: #f5f5f5; }
        .container { max-width: 1200px; margin: 0 auto; }
        .header { background: #fff; padding: 20px; border-radius: 8px; margin-bottom: 20px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 20px; margin-bottom: 20px; }
        .stat-card { background: #fff; padding: 20px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .stat-value { font-size: 2em; font-weight: bold; color: #2196F3; }
        .stat-label { color: #666; margin-top: 5px; }
        .warning { background: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 8px; margin-bottom: 20px; }
        .api-links { background: #fff; padding: 20px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .api-links a { display: block; margin: 5px 0; color: #2196F3; text-decoration: none; }
        .api-links a:hover { text-decoration: underline; }
        .refresh-btn { background: #2196F3; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer; }
        .refresh-btn:hover { background: #1976D2; }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🔍 Uniswap V3 Mempool Monitor</h1>
            <p><strong>🔒 RESEARCH MODE ONLY</strong> - Detection and analysis for defensive purposes</p>
        </div>
        
        <div class="warning">
            <strong>⚠️ Important:</strong> This tool is for research and defensive purposes only. 
            It does not and will not submit any transactions to the blockchain.
        </div>
        
        <div class="stats-grid" id="stats-grid">
            <div class="stat-card">
                <div class="stat-value" id="total-transactions">Loading...</div>
                <div class="stat-label">Total Transactions</div>
            </div>
            <div class="stat-card">
                <div class="stat-value" id="uniswap-transactions">Loading...</div>
                <div class="stat-label">Uniswap Transactions</div>
            </div>
            <div class="stat-card">
                <div class="stat-value" id="large-swaps">Loading...</div>
                <div class="stat-label">Large Swaps Detected</div>
            </div>
            <div class="stat-card">
                <div class="stat-value" id="alerts-sent">Loading...</div>
                <div class="stat-label">Alerts Sent</div>
            </div>
        </div>
        
        <div class="api-links">
            <h3>API Endpoints</h3>
            <button class="refresh-btn" onclick="loadStats()">Refresh Stats</button>
            <br><br>
            <a href="/api/stats" target="_blank">📊 Statistics</a>
            <a href="/api/transactions?limit=10" target="_blank">📋 Recent Transactions</a>
            <a href="/api/large-swaps?limit=10" target="_blank">🎯 Large Swaps</a>
            <a href="/api/alert-stats" target="_blank">🚨 Alert Statistics</a>
            <a href="/api/prices" target="_blank">💰 Price Information</a>
            <a href="/api/config" target="_blank">⚙️ Configuration</a>
            <a href="/health" target="_blank">❤️ Health Check</a>
        </div>
    </div>

    <script>
        async function loadStats() {
            try {
                const response = await fetch('/api/stats');
                const stats = await response.json();
                
                document.getElementById('total-transactions').textContent = stats.totalTransactions.toLocaleString();
                document.getElementById('uniswap-transactions').textContent = stats.uniswapTransactions.toLocaleString();
                document.getElementById('large-swaps').textContent = stats.largeSwaps.toLocaleString();
                document.getElementById('alerts-sent').textContent = stats.alertsSent.toLocaleString();
            } catch (error) {
                console.error('Failed to load stats:', error);
            }
        }
        
        // Load stats on page load
        loadStats();
        
        // Auto-refresh every 30 seconds
        setInterval(loadStats, 30000);
    </script>
</body>
</html>
      `);
    });

    // 404 handler
    this.app.use((req, res) => {
      res.status(404).json({ 
        error: 'Not found',
        mode: 'RESEARCH_ONLY',
        availableEndpoints: [
          '/health',
          '/api/stats',
          '/api/transactions',
          '/api/large-swaps',
          '/api/alert-stats',
          '/api/prices',
          '/api/config'
        ]
      });
    });

    // Error handler
    this.app.use((error, req, res, next) => {
      logger.error('Dashboard server error', { error: error.message });
      res.status(500).json({ 
        error: 'Internal server error',
        mode: 'RESEARCH_ONLY'
      });
    });
  }
}

// Start the application
const app = new Application();
app.start().catch(error => {
  logger.error('Application startup failed', { error: error.message });
  process.exit(1);
});
