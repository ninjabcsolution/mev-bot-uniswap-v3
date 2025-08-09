import sqlite3 from 'sqlite3';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { mkdirSync } from 'fs';
import { dirname } from 'path';

class Database {
  constructor() {
    this.db = null;
    this.init();
  }

  async init() {
    try {
      // Ensure database directory exists
      const dbDir = dirname(config.database.path);
      mkdirSync(dbDir, { recursive: true });

      // Initialize SQLite database
      this.db = new sqlite3.Database(config.database.path, (err) => {
        if (err) {
          logger.error('Database connection failed', { error: err.message });
          throw err;
        }
        logger.info('Database connected', { path: config.database.path });
      });

      // Create tables
      await this.createTables();
    } catch (error) {
      logger.error('Database initialization failed', { error: error.message });
      throw error;
    }
  }

  async createTables() {
    return new Promise((resolve, reject) => {
      const createTransactionsTable = `
        CREATE TABLE IF NOT EXISTS transactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tx_hash TEXT UNIQUE NOT NULL,
          from_address TEXT NOT NULL,
          to_address TEXT NOT NULL,
          value TEXT NOT NULL,
          gas_limit TEXT,
          gas_price TEXT,
          max_priority_fee TEXT,
          max_fee_per_gas TEXT,
          function_name TEXT,
          function_signature TEXT,
          estimated_usd_value REAL,
          token_in TEXT,
          token_out TEXT,
          amount_in TEXT,
          amount_out TEXT,
          pool_address TEXT,
          detected_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          block_number INTEGER,
          block_timestamp DATETIME,
          status TEXT DEFAULT 'pending',
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `;

      const createAlertsTable = `
        CREATE TABLE IF NOT EXISTS alerts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tx_hash TEXT NOT NULL,
          alert_type TEXT NOT NULL,
          message TEXT NOT NULL,
          estimated_usd_value REAL,
          webhook_sent BOOLEAN DEFAULT FALSE,
          discord_sent BOOLEAN DEFAULT FALSE,
          slack_sent BOOLEAN DEFAULT FALSE,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (tx_hash) REFERENCES transactions (tx_hash)
        )
      `;

      const createStatsTable = `
        CREATE TABLE IF NOT EXISTS stats (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          date TEXT NOT NULL,
          total_transactions INTEGER DEFAULT 0,
          large_swaps INTEGER DEFAULT 0,
          total_volume_usd REAL DEFAULT 0,
          avg_gas_price REAL DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `;

      const createIndexes = `
        CREATE INDEX IF NOT EXISTS idx_tx_hash ON transactions(tx_hash);
        CREATE INDEX IF NOT EXISTS idx_detected_at ON transactions(detected_at);
        CREATE INDEX IF NOT EXISTS idx_estimated_usd ON transactions(estimated_usd_value);
        CREATE INDEX IF NOT EXISTS idx_alerts_tx_hash ON alerts(tx_hash);
        CREATE INDEX IF NOT EXISTS idx_stats_date ON stats(date);
      `;

      this.db.exec(createTransactionsTable + createAlertsTable + createStatsTable + createIndexes, (err) => {
        if (err) {
          logger.error('Failed to create database tables', { error: err.message });
          reject(err);
        } else {
          logger.info('Database tables created successfully');
          resolve();
        }
      });
    });
  }

  async insertTransaction(txData) {
    return new Promise((resolve, reject) => {
      const sql = `
        INSERT OR REPLACE INTO transactions (
          tx_hash, from_address, to_address, value, gas_limit, gas_price,
          max_priority_fee, max_fee_per_gas, function_name, function_signature,
          estimated_usd_value, token_in, token_out, amount_in, amount_out,
          pool_address, block_number, block_timestamp, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      const params = [
        txData.txHash,
        txData.fromAddress,
        txData.toAddress,
        txData.value,
        txData.gasLimit,
        txData.gasPrice,
        txData.maxPriorityFee,
        txData.maxFeePerGas,
        txData.functionName,
        txData.functionSignature,
        txData.estimatedUsdValue,
        txData.tokenIn,
        txData.tokenOut,
        txData.amountIn,
        txData.amountOut,
        txData.poolAddress,
        txData.blockNumber,
        txData.blockTimestamp,
        txData.status || 'pending'
      ];

      this.db.run(sql, params, function(err) {
        if (err) {
          logger.error('Failed to insert transaction', { error: err.message, txHash: txData.txHash });
          reject(err);
        } else {
          logger.debug('Transaction inserted', { txHash: txData.txHash, id: this.lastID });
          resolve(this.lastID);
        }
      });
    });
  }

  async insertAlert(alertData) {
    return new Promise((resolve, reject) => {
      const sql = `
        INSERT INTO alerts (
          tx_hash, alert_type, message, estimated_usd_value,
          webhook_sent, discord_sent, slack_sent
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `;

      const params = [
        alertData.txHash,
        alertData.alertType,
        alertData.message,
        alertData.estimatedUsdValue,
        alertData.webhookSent || false,
        alertData.discordSent || false,
        alertData.slackSent || false
      ];

      this.db.run(sql, params, function(err) {
        if (err) {
          logger.error('Failed to insert alert', { error: err.message, txHash: alertData.txHash });
          reject(err);
        } else {
          logger.debug('Alert inserted', { txHash: alertData.txHash, id: this.lastID });
          resolve(this.lastID);
        }
      });
    });
  }

  async getTransactions(limit = 100, offset = 0) {
    return new Promise((resolve, reject) => {
      const sql = `
        SELECT * FROM transactions 
        ORDER BY detected_at DESC 
        LIMIT ? OFFSET ?
      `;

      this.db.all(sql, [limit, offset], (err, rows) => {
        if (err) {
          logger.error('Failed to get transactions', { error: err.message });
          reject(err);
        } else {
          resolve(rows);
        }
      });
    });
  }

  async getLargeSwaps(minUsdValue = 5000, limit = 50) {
    return new Promise((resolve, reject) => {
      const sql = `
        SELECT * FROM transactions 
        WHERE estimated_usd_value >= ? 
        ORDER BY estimated_usd_value DESC 
        LIMIT ?
      `;

      this.db.all(sql, [minUsdValue, limit], (err, rows) => {
        if (err) {
          logger.error('Failed to get large swaps', { error: err.message });
          reject(err);
        } else {
          resolve(rows);
        }
      });
    });
  }

  async getStats(days = 7) {
    return new Promise((resolve, reject) => {
      const sql = `
        SELECT 
          COUNT(*) as total_transactions,
          COUNT(CASE WHEN estimated_usd_value >= ? THEN 1 END) as large_swaps,
          SUM(estimated_usd_value) as total_volume_usd,
          AVG(CAST(gas_price as REAL)) as avg_gas_price,
          DATE(detected_at) as date
        FROM transactions 
        WHERE detected_at >= datetime('now', '-' || ? || ' days')
        GROUP BY DATE(detected_at)
        ORDER BY date DESC
      `;

      this.db.all(sql, [config.monitoring.usdThreshold, days], (err, rows) => {
        if (err) {
          logger.error('Failed to get stats', { error: err.message });
          reject(err);
        } else {
          resolve(rows);
        }
      });
    });
  }

  async exportAlerts(startDate, endDate) {
    return new Promise((resolve, reject) => {
      const sql = `
        SELECT 
          a.*,
          t.from_address,
          t.to_address,
          t.function_name,
          t.detected_at as tx_detected_at
        FROM alerts a
        JOIN transactions t ON a.tx_hash = t.tx_hash
        WHERE a.created_at BETWEEN ? AND ?
        ORDER BY a.created_at DESC
      `;

      this.db.all(sql, [startDate, endDate], (err, rows) => {
        if (err) {
          logger.error('Failed to export alerts', { error: err.message });
          reject(err);
        } else {
          resolve(rows);
        }
      });
    });
  }

  async close() {
    return new Promise((resolve, reject) => {
      if (this.db) {
        this.db.close((err) => {
          if (err) {
            logger.error('Failed to close database', { error: err.message });
            reject(err);
          } else {
            logger.info('Database connection closed');
            resolve();
          }
        });
      } else {
        resolve();
      }
    });
  }
}

export default Database;
