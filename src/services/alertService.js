import axios from 'axios';
import { config } from '../config/index.js';
import { logger, complianceLogger } from '../utils/logger.js';

class AlertService {
  constructor(database) {
    this.database = database;
    this.webhookUrl = config.alerts.webhookUrl;
    this.discordWebhookUrl = config.alerts.discordWebhookUrl;
    this.slackWebhookUrl = config.alerts.slackWebhookUrl;
    
    // Rate limiting
    this.lastAlertTime = 0;
    this.alertCooldown = 1000; // 1 second between alerts
    
    // Alert queue for batch processing
    this.alertQueue = [];
    this.processingQueue = false;
    
    this.startQueueProcessor();
  }

  async createAlert(transactionData, decodedTx, estimatedValue) {
    try {
      // Safety check - ensure research mode
      if (!config.safety.researchModeOnly) {
        logger.error('SAFETY VIOLATION: Alert system called outside research mode');
        return;
      }

      const alertData = {
        txHash: transactionData.hash,
        alertType: 'large_swap',
        estimatedUsdValue: estimatedValue?.usdValue || 0,
        message: this.formatAlertMessage(transactionData, decodedTx, estimatedValue),
        timestamp: new Date().toISOString(),
        transactionData,
        decodedTx,
        estimatedValue
      };

      // Log compliance information
      if (config.safety.enableComplianceLogging) {
        complianceLogger.info('Large swap detected - Research alert generated', {
          txHash: transactionData.hash,
          estimatedUsdValue: estimatedValue?.usdValue,
          fromAddress: transactionData.from,
          toAddress: transactionData.to,
          functionName: decodedTx?.functionName,
          researchMode: true,
          alertType: 'detection_only'
        });
      }

      // Add to database
      await this.database.insertAlert({
        txHash: alertData.txHash,
        alertType: alertData.alertType,
        message: alertData.message,
        estimatedUsdValue: alertData.estimatedUsdValue
      });

      // Add to alert queue
      this.alertQueue.push(alertData);

      logger.info('🚨 Large swap alert created', {
        txHash: alertData.txHash,
        estimatedUsdValue: alertData.estimatedUsdValue,
        functionName: decodedTx?.functionName
      });

      return alertData;
    } catch (error) {
      logger.error('Failed to create alert', { 
        error: error.message,
        txHash: transactionData?.hash 
      });
      throw error;
    }
  }

  formatAlertMessage(transactionData, decodedTx, estimatedValue) {
    try {
      const primarySwap = decodedTx?.swapType === 'multicall' 
        ? decodedTx.calls?.[0] 
        : decodedTx;

      const tokenInfo = this.getTokenDisplayInfo(primarySwap);
      const gasInfo = this.getGasInfo(transactionData);
      
      return {
        title: '🚨 Large Uniswap V3 Swap Detected',
        summary: `${estimatedValue?.usdValue ? `$${estimatedValue.usdValue.toLocaleString()}` : 'Unknown'} swap detected`,
        details: {
          txHash: transactionData.hash,
          from: transactionData.from,
          to: transactionData.to,
          function: decodedTx?.functionName || 'unknown',
          swapType: primarySwap?.swapType || 'unknown',
          tokenIn: tokenInfo.tokenIn,
          tokenOut: tokenInfo.tokenOut,
          amountIn: tokenInfo.amountIn,
          amountOut: tokenInfo.amountOut,
          estimatedUsdValue: estimatedValue?.usdValue,
          gasPrice: gasInfo.gasPrice,
          maxPriorityFee: gasInfo.maxPriorityFee,
          gasLimit: gasInfo.gasLimit,
          timestamp: new Date().toISOString(),
          isEthSwap: primarySwap?.isEthSwap || false
        },
        compliance: {
          mode: 'RESEARCH_ONLY',
          purpose: 'Detection and analysis only - No transaction submission',
          timestamp: new Date().toISOString()
        }
      };
    } catch (error) {
      logger.error('Failed to format alert message', { error: error.message });
      return {
        title: '🚨 Large Swap Alert',
        summary: 'Error formatting alert details',
        error: error.message,
        txHash: transactionData?.hash
      };
    }
  }

  getTokenDisplayInfo(decodedTx) {
    if (!decodedTx) return {};

    return {
      tokenIn: this.formatTokenAddress(decodedTx.tokenIn),
      tokenOut: this.formatTokenAddress(decodedTx.tokenOut),
      amountIn: decodedTx.amountIn ? this.formatAmount(decodedTx.amountIn) : 'Unknown',
      amountOut: decodedTx.amountOut || decodedTx.amountOutMinimum 
        ? this.formatAmount(decodedTx.amountOut || decodedTx.amountOutMinimum) 
        : 'Unknown'
    };
  }

  getGasInfo(transactionData) {
    return {
      gasPrice: transactionData.gasPrice ? `${parseInt(transactionData.gasPrice) / 1e9} Gwei` : 'Unknown',
      maxPriorityFee: transactionData.maxPriorityFeePerGas 
        ? `${parseInt(transactionData.maxPriorityFeePerGas) / 1e9} Gwei` 
        : 'Unknown',
      gasLimit: transactionData.gasLimit ? parseInt(transactionData.gasLimit).toLocaleString() : 'Unknown'
    };
  }

  formatTokenAddress(address) {
    if (!address) return 'Unknown';
    
    // Common token names
    const tokenNames = {
      '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2': 'WETH',
      '0xA0b86a33E6441b8C4505B8C4505B8C4505B8C4505': 'USDC',
      '0xdAC17F958D2ee523a2206206994597C13D831ec7': 'USDT',
      '0x6B175474E89094C44Da98b954EedeAC495271d0F': 'DAI',
      '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599': 'WBTC',
      '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984': 'UNI'
    };

    return tokenNames[address] || `${address.slice(0, 6)}...${address.slice(-4)}`;
  }

  formatAmount(amount) {
    try {
      const num = parseFloat(amount);
      if (num > 1e18) {
        return `${(num / 1e18).toFixed(2)}`;
      } else if (num > 1e6) {
        return `${(num / 1e6).toFixed(2)}M`;
      } else if (num > 1e3) {
        return `${(num / 1e3).toFixed(2)}K`;
      }
      return num.toFixed(2);
    } catch (error) {
      return amount.toString();
    }
  }

  startQueueProcessor() {
    setInterval(async () => {
      if (!this.processingQueue && this.alertQueue.length > 0) {
        await this.processAlertQueue();
      }
    }, 2000); // Process every 2 seconds
  }

  async processAlertQueue() {
    if (this.processingQueue || this.alertQueue.length === 0) {
      return;
    }

    this.processingQueue = true;

    try {
      const alertsToProcess = this.alertQueue.splice(0, 5); // Process up to 5 alerts at once
      
      for (const alert of alertsToProcess) {
        await this.sendNotifications(alert);
        
        // Rate limiting
        if (Date.now() - this.lastAlertTime < this.alertCooldown) {
          await new Promise(resolve => setTimeout(resolve, this.alertCooldown));
        }
        this.lastAlertTime = Date.now();
      }
    } catch (error) {
      logger.error('Error processing alert queue', { error: error.message });
    } finally {
      this.processingQueue = false;
    }
  }

  async sendNotifications(alertData) {
    const notifications = [];

    try {
      // Send to generic webhook
      if (this.webhookUrl) {
        notifications.push(this.sendWebhook(alertData));
      }

      // Send to Discord
      if (this.discordWebhookUrl) {
        notifications.push(this.sendDiscordAlert(alertData));
      }

      // Send to Slack
      if (this.slackWebhookUrl) {
        notifications.push(this.sendSlackAlert(alertData));
      }

      // Wait for all notifications to complete
      const results = await Promise.allSettled(notifications);
      
      // Update database with notification status
      const updateData = {
        webhookSent: false,
        discordSent: false,
        slackSent: false
      };

      let index = 0;
      if (this.webhookUrl) {
        updateData.webhookSent = results[index].status === 'fulfilled';
        index++;
      }
      if (this.discordWebhookUrl) {
        updateData.discordSent = results[index].status === 'fulfilled';
        index++;
      }
      if (this.slackWebhookUrl) {
        updateData.slackSent = results[index].status === 'fulfilled';
      }

      logger.info('Notifications sent', {
        txHash: alertData.txHash,
        ...updateData
      });

    } catch (error) {
      logger.error('Failed to send notifications', { 
        error: error.message,
        txHash: alertData.txHash 
      });
    }
  }

  async sendWebhook(alertData) {
    try {
      const payload = {
        ...alertData.message,
        metadata: {
          service: 'uniswap-mempool-monitor',
          version: '1.0.0',
          timestamp: alertData.timestamp
        }
      };

      const response = await axios.post(this.webhookUrl, payload, {
        timeout: 5000,
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'Uniswap-Mempool-Monitor/1.0.0'
        }
      });

      logger.debug('Webhook sent successfully', { 
        txHash: alertData.txHash,
        status: response.status 
      });

      return true;
    } catch (error) {
      logger.error('Failed to send webhook', { 
        error: error.message,
        txHash: alertData.txHash 
      });
      throw error;
    }
  }

  async sendDiscordAlert(alertData) {
    try {
      const embed = {
        title: alertData.message.title,
        description: alertData.message.summary,
        color: 0xff6b35, // Orange color
        fields: [
          {
            name: 'Transaction Hash',
            value: `\`${alertData.message.details.txHash}\``,
            inline: false
          },
          {
            name: 'Function',
            value: alertData.message.details.function,
            inline: true
          },
          {
            name: 'USD Value',
            value: alertData.message.details.estimatedUsdValue 
              ? `$${alertData.message.details.estimatedUsdValue.toLocaleString()}`
              : 'Unknown',
            inline: true
          },
          {
            name: 'From → To',
            value: `${alertData.message.details.tokenIn} → ${alertData.message.details.tokenOut}`,
            inline: true
          },
          {
            name: 'Gas Price',
            value: alertData.message.details.gasPrice,
            inline: true
          }
        ],
        footer: {
          text: '🔒 RESEARCH MODE - Detection Only'
        },
        timestamp: alertData.timestamp
      };

      const payload = {
        embeds: [embed]
      };

      const response = await axios.post(this.discordWebhookUrl, payload, {
        timeout: 5000,
        headers: {
          'Content-Type': 'application/json'
        }
      });

      logger.debug('Discord alert sent successfully', { 
        txHash: alertData.txHash,
        status: response.status 
      });

      return true;
    } catch (error) {
      logger.error('Failed to send Discord alert', { 
        error: error.message,
        txHash: alertData.txHash 
      });
      throw error;
    }
  }

  async sendSlackAlert(alertData) {
    try {
      const payload = {
        text: alertData.message.title,
        attachments: [
          {
            color: 'warning',
            fields: [
              {
                title: 'Transaction Hash',
                value: alertData.message.details.txHash,
                short: false
              },
              {
                title: 'Function',
                value: alertData.message.details.function,
                short: true
              },
              {
                title: 'USD Value',
                value: alertData.message.details.estimatedUsdValue 
                  ? `$${alertData.message.details.estimatedUsdValue.toLocaleString()}`
                  : 'Unknown',
                short: true
              },
              {
                title: 'Swap',
                value: `${alertData.message.details.tokenIn} → ${alertData.message.details.tokenOut}`,
                short: true
              },
              {
                title: 'Gas Price',
                value: alertData.message.details.gasPrice,
                short: true
              }
            ],
            footer: '🔒 RESEARCH MODE - Detection Only',
            ts: Math.floor(Date.parse(alertData.timestamp) / 1000)
          }
        ]
      };

      const response = await axios.post(this.slackWebhookUrl, payload, {
        timeout: 5000,
        headers: {
          'Content-Type': 'application/json'
        }
      });

      logger.debug('Slack alert sent successfully', { 
        txHash: alertData.txHash,
        status: response.status 
      });

      return true;
    } catch (error) {
      logger.error('Failed to send Slack alert', { 
        error: error.message,
        txHash: alertData.txHash 
      });
      throw error;
    }
  }

  // Get alert statistics
  async getAlertStats(days = 7) {
    try {
      const stats = await this.database.getStats(days);
      return {
        totalAlerts: stats.reduce((sum, day) => sum + day.large_swaps, 0),
        totalVolume: stats.reduce((sum, day) => sum + (day.total_volume_usd || 0), 0),
        avgDailyAlerts: stats.length > 0 ? stats.reduce((sum, day) => sum + day.large_swaps, 0) / stats.length : 0,
        dailyBreakdown: stats
      };
    } catch (error) {
      logger.error('Failed to get alert stats', { error: error.message });
      return null;
    }
  }

  // Export alerts for compliance
  async exportAlerts(startDate, endDate) {
    try {
      const alerts = await this.database.exportAlerts(startDate, endDate);
      
      // Add compliance metadata
      const exportData = {
        exportTimestamp: new Date().toISOString(),
        mode: 'RESEARCH_ONLY',
        purpose: 'Compliance and audit trail',
        dateRange: { startDate, endDate },
        totalAlerts: alerts.length,
        alerts: alerts.map(alert => ({
          ...alert,
          compliance_note: 'Research/detection only - No transaction submission performed'
        }))
      };

      // Log the export for compliance
      if (config.safety.enableComplianceLogging) {
        complianceLogger.info('Alert data exported for compliance review', {
          exportTimestamp: exportData.exportTimestamp,
          dateRange: exportData.dateRange,
          totalAlerts: exportData.totalAlerts,
          requestedBy: 'system'
        });
      }

      return exportData;
    } catch (error) {
      logger.error('Failed to export alerts', { error: error.message });
      throw error;
    }
  }
}

export default AlertService;
