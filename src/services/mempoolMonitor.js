import WebSocket from 'ws';
import { ethers } from 'ethers';
import { config } from '../config/index.js';
import { logger, complianceLogger } from '../utils/logger.js';
import Database from '../database/index.js';
import PriceService from './priceService.js';
import TransactionDecoder from './transactionDecoder.js';
import AlertService from './alertService.js';

class MempoolMonitor {
  constructor() {
    this.ws = null;
    this.provider = null;
    this.database = null;
    this.priceService = null;
    this.transactionDecoder = null;
    this.alertService = null;
    
    // Connection state
    this.isConnected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 10;
    this.reconnectDelay = 5000; // 5 seconds
    
    // Statistics
    this.stats = {
      totalTransactions: 0,
      uniswapTransactions: 0,
      largeSwaps: 0,
      alertsSent: 0,
      startTime: Date.now(),
      lastTransaction: null
    };

    // Transaction processing
    this.processingQueue = [];
    this.isProcessing = false;
    
    // Safety checks
    this.safetyChecks();
  }

  safetyChecks() {
    // Ensure research mode is enabled
    if (!config.safety.researchModeOnly) {
      logger.error('🚨 SAFETY VIOLATION: Research mode must be enabled');
      process.exit(1);
    }

    // Log safety status
    logger.info('🔒 Safety checks passed', {
      researchMode: config.safety.researchModeOnly,
      complianceLogging: config.safety.enableComplianceLogging,
      purpose: 'Research and detection only - No transaction submission'
    });

    // Compliance logging
    if (config.safety.enableComplianceLogging) {
      complianceLogger.info('Mempool monitor initialized in research mode', {
        mode: 'RESEARCH_ONLY',
        purpose: 'Large swap detection and analysis',
        noTransactionSubmission: true,
        timestamp: new Date().toISOString()
      });
    }
  }

  async initialize() {
    try {
      logger.info('Initializing Mempool Monitor...');

      // Initialize database
      this.database = new Database();
      await this.database.init();

      // Initialize services
      this.priceService = new PriceService();
      this.transactionDecoder = new TransactionDecoder();
      this.alertService = new AlertService(this.database);

      // Initialize Ethereum provider
      this.provider = new ethers.JsonRpcProvider(config.ethereum.httpUrl);

      // Test connection
      const network = await this.provider.getNetwork();
      logger.info('Connected to Ethereum network', { 
        chainId: network.chainId.toString(),
        name: network.name 
      });

      // Start processing queue
      this.startProcessingQueue();

      logger.info('✅ Mempool Monitor initialized successfully');
      return true;
    } catch (error) {
      logger.error('Failed to initialize Mempool Monitor', { error: error.message });
      throw error;
    }
  }

  async start() {
    try {
      if (!this.database || !this.priceService || !this.transactionDecoder || !this.alertService) {
        throw new Error('Monitor not properly initialized. Call initialize() first.');
      }

      logger.info('🚀 Starting Mempool Monitor', {
        wsUrl: config.ethereum.wsUrl,
        usdThreshold: config.monitoring.usdThreshold,
        researchMode: config.safety.researchModeOnly
      });

      await this.connectWebSocket();
      
      // Start statistics reporting
      this.startStatsReporting();

      logger.info('✅ Mempool Monitor started successfully');
    } catch (error) {
      logger.error('Failed to start Mempool Monitor', { error: error.message });
      throw error;
    }
  }

  async connectWebSocket() {
    try {
      if (this.ws) {
        this.ws.close();
      }

      logger.info('Connecting to Ethereum WebSocket...', { url: config.ethereum.wsUrl });

      this.ws = new WebSocket(config.ethereum.wsUrl);

      this.ws.on('open', () => {
        logger.info('✅ WebSocket connected');
        this.isConnected = true;
        this.reconnectAttempts = 0;
        
        // Subscribe to pending transactions
        this.subscribeToPendingTransactions();
      });

      this.ws.on('message', (data) => {
        try {
          const message = JSON.parse(data.toString());
          this.handleWebSocketMessage(message);
        } catch (error) {
          logger.debug('Failed to parse WebSocket message', { error: error.message });
        }
      });

      this.ws.on('error', (error) => {
        logger.error('WebSocket error', { error: error.message });
        this.isConnected = false;
      });

      this.ws.on('close', (code, reason) => {
        logger.warn('WebSocket connection closed', { 
          code, 
          reason: reason.toString(),
          reconnectAttempts: this.reconnectAttempts 
        });
        this.isConnected = false;
        this.scheduleReconnect();
      });

    } catch (error) {
      logger.error('Failed to connect WebSocket', { error: error.message });
      throw error;
    }
  }

  subscribeToPendingTransactions() {
    try {
      const subscription = {
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_subscribe',
        params: ['newPendingTransactions', true] // true to get full transaction objects
      };

      this.ws.send(JSON.stringify(subscription));
      logger.info('📡 Subscribed to pending transactions');
    } catch (error) {
      logger.error('Failed to subscribe to pending transactions', { error: error.message });
    }
  }

  handleWebSocketMessage(message) {
    try {
      // Handle subscription confirmation
      if (message.id === 1 && message.result) {
        logger.info('Subscription confirmed', { subscriptionId: message.result });
        return;
      }

      // Handle pending transaction notifications
      if (message.method === 'eth_subscription' && message.params) {
        const transaction = message.params.result;
        if (transaction) {
          this.queueTransaction(transaction);
        }
      }
    } catch (error) {
      logger.debug('Error handling WebSocket message', { error: error.message });
    }
  }

  queueTransaction(transaction) {
    try {
      // Basic validation
      if (!transaction.hash || !transaction.to || !transaction.input) {
        return;
      }

      // Update stats
      this.stats.totalTransactions++;
      this.stats.lastTransaction = Date.now();

      // Add to processing queue
      this.processingQueue.push(transaction);

      // Log every 100 transactions
      if (this.stats.totalTransactions % 100 === 0) {
        logger.debug('Transaction queue status', {
          totalProcessed: this.stats.totalTransactions,
          queueSize: this.processingQueue.length,
          uniswapTxs: this.stats.uniswapTransactions,
          largeSwaps: this.stats.largeSwaps
        });
      }
    } catch (error) {
      logger.debug('Error queuing transaction', { error: error.message });
    }
  }

  startProcessingQueue() {
    setInterval(async () => {
      if (!this.isProcessing && this.processingQueue.length > 0) {
        await this.processTransactionQueue();
      }
    }, 100); // Process every 100ms
  }

  async processTransactionQueue() {
    if (this.isProcessing || this.processingQueue.length === 0) {
      return;
    }

    this.isProcessing = true;

    try {
      // Process up to 10 transactions at once
      const transactionsToProcess = this.processingQueue.splice(0, 10);
      
      const processingPromises = transactionsToProcess.map(tx => 
        this.processTransaction(tx).catch(error => {
          logger.debug('Error processing individual transaction', { 
            txHash: tx.hash,
            error: error.message 
          });
        })
      );

      await Promise.all(processingPromises);
    } catch (error) {
      logger.error('Error processing transaction queue', { error: error.message });
    } finally {
      this.isProcessing = false;
    }
  }

  async processTransaction(transaction) {
    try {
      // Check if it's a Uniswap V3 transaction
      if (!this.transactionDecoder.isUniswapV3Transaction(transaction)) {
        return;
      }

      this.stats.uniswapTransactions++;

      // Decode the transaction
      const decodedTx = this.transactionDecoder.decodeTransaction(transaction);
      if (!decodedTx) {
        logger.debug('Failed to decode Uniswap transaction', { txHash: transaction.hash });
        return;
      }

      // Extract primary swap for analysis
      const primarySwap = this.transactionDecoder.extractPrimarySwap(decodedTx);
      
      // Estimate USD value
      const estimatedValue = await this.estimateTransactionValue(transaction, primarySwap);
      
      // Check if it meets the threshold for alerting
      if (estimatedValue && estimatedValue.usdValue >= config.monitoring.usdThreshold) {
        this.stats.largeSwaps++;
        
        // Store in database
        await this.storeTransaction(transaction, decodedTx, estimatedValue);
        
        // Create alert
        await this.alertService.createAlert(transaction, decodedTx, estimatedValue);
        
        this.stats.alertsSent++;
        
        logger.info('🎯 Large swap detected and processed', {
          txHash: transaction.hash,
          estimatedUsdValue: estimatedValue.usdValue,
          functionName: decodedTx.functionName,
          tokenIn: primarySwap.tokenIn,
          tokenOut: primarySwap.tokenOut
        });
      } else {
        // Still store smaller transactions for analysis
        await this.storeTransaction(transaction, decodedTx, estimatedValue);
      }

    } catch (error) {
      logger.debug('Error processing transaction', { 
        txHash: transaction.hash,
        error: error.message 
      });
    }
  }

  async estimateTransactionValue(transaction, decodedTx) {
    try {
      let estimatedValue = null;

      // Handle ETH swaps
      if (transaction.value && transaction.value !== '0') {
        estimatedValue = await this.priceService.estimateEthValue(transaction.value);
        if (estimatedValue) {
          return estimatedValue;
        }
      }

      // Handle token swaps
      if (decodedTx.tokenIn && decodedTx.amountIn) {
        const tokenValue = this.priceService.calculateUsdValue(
          decodedTx.tokenIn,
          decodedTx.amountIn,
          18 // Default to 18 decimals, could be improved with token metadata
        );
        
        if (tokenValue) {
          return tokenValue;
        }

        // Try fetching price by contract if not in cache
        const priceData = await this.priceService.getTokenPriceByContract(decodedTx.tokenIn);
        if (priceData) {
          return this.priceService.calculateUsdValue(decodedTx.tokenIn, decodedTx.amountIn, 18);
        }
      }

      // Handle output-based swaps
      if (decodedTx.tokenOut && (decodedTx.amountOut || decodedTx.amountInMaximum)) {
        const amount = decodedTx.amountOut || decodedTx.amountInMaximum;
        const tokenValue = this.priceService.calculateUsdValue(decodedTx.tokenOut, amount, 18);
        
        if (tokenValue) {
          return tokenValue;
        }
      }

      return null;
    } catch (error) {
      logger.debug('Error estimating transaction value', { 
        txHash: transaction.hash,
        error: error.message 
      });
      return null;
    }
  }

  async storeTransaction(transaction, decodedTx, estimatedValue) {
    try {
      const primarySwap = this.transactionDecoder.extractPrimarySwap(decodedTx);
      
      const txData = {
        txHash: transaction.hash,
        fromAddress: transaction.from,
        toAddress: transaction.to,
        value: transaction.value || '0',
        gasLimit: transaction.gas,
        gasPrice: transaction.gasPrice,
        maxPriorityFee: transaction.maxPriorityFeePerGas,
        maxFeePerGas: transaction.maxFeePerGas,
        functionName: decodedTx.functionName,
        functionSignature: decodedTx.functionSignature,
        estimatedUsdValue: estimatedValue?.usdValue || null,
        tokenIn: primarySwap?.tokenIn || null,
        tokenOut: primarySwap?.tokenOut || null,
        amountIn: primarySwap?.amountIn || null,
        amountOut: primarySwap?.amountOut || primarySwap?.amountOutMinimum || null,
        poolAddress: null, // Could be extracted from pool swaps
        blockNumber: null, // Will be updated when mined
        blockTimestamp: null,
        status: 'pending'
      };

      await this.database.insertTransaction(txData);
    } catch (error) {
      logger.debug('Error storing transaction', { 
        txHash: transaction.hash,
        error: error.message 
      });
    }
  }

  scheduleReconnect() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      logger.error('Max reconnection attempts reached. Stopping monitor.');
      process.exit(1);
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1); // Exponential backoff

    logger.info(`Scheduling reconnection attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts} in ${delay}ms`);

    setTimeout(() => {
      this.connectWebSocket().catch(error => {
        logger.error('Reconnection failed', { error: error.message });
      });
    }, delay);
  }

  startStatsReporting() {
    setInterval(() => {
      const uptime = Date.now() - this.stats.startTime;
      const uptimeHours = (uptime / (1000 * 60 * 60)).toFixed(2);
      
      logger.info('📊 Monitor Statistics', {
        uptime: `${uptimeHours} hours`,
        totalTransactions: this.stats.totalTransactions,
        uniswapTransactions: this.stats.uniswapTransactions,
        largeSwaps: this.stats.largeSwaps,
        alertsSent: this.stats.alertsSent,
        queueSize: this.processingQueue.length,
        isConnected: this.isConnected,
        priceServiceStale: this.priceService.isStale()
      });
    }, 60000); // Every minute
  }

  getStats() {
    const uptime = Date.now() - this.stats.startTime;
    return {
      ...this.stats,
      uptime,
      queueSize: this.processingQueue.length,
      isConnected: this.isConnected,
      priceServiceStale: this.priceService?.isStale() || false
    };
  }

  async stop() {
    try {
      logger.info('Stopping Mempool Monitor...');

      if (this.ws) {
        this.ws.close();
        this.ws = null;
      }

      if (this.database) {
        await this.database.close();
      }

      logger.info('✅ Mempool Monitor stopped');
    } catch (error) {
      logger.error('Error stopping Mempool Monitor', { error: error.message });
    }
  }

  // Graceful shutdown
  setupGracefulShutdown() {
    const shutdown = async (signal) => {
      logger.info(`Received ${signal}. Shutting down gracefully...`);
      await this.stop();
      process.exit(0);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGQUIT', () => shutdown('SIGQUIT'));
  }
}

export default MempoolMonitor;
