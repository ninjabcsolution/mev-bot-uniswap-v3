import axios from 'axios';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';

class PriceService {
  constructor() {
    this.prices = new Map();
    this.lastUpdate = 0;
    this.updateInterval = config.monitoring.priceUpdateInterval;
    this.apiKey = config.priceApi.coinGeckoApiKey;
    this.baseUrl = config.priceApi.baseUrl;
    
    // Common token addresses to CoinGecko IDs mapping
    this.tokenMapping = {
      '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2': 'ethereum', // WETH
      '0xA0b86a33E6441b8C4505B8C4505B8C4505B8C4505': 'usd-coin', // USDC
      '0xdAC17F958D2ee523a2206206994597C13D831ec7': 'tether', // USDT
      '0x6B175474E89094C44Da98b954EedeAC495271d0F': 'dai', // DAI
      '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599': 'wrapped-bitcoin', // WBTC
      '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984': 'uniswap', // UNI
      '0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9': 'aave', // AAVE
      '0xC18360217D8F7Ab5e7c516566761Ea12Ce7F9D72': 'ethereum-name-service', // ENS
      '0x514910771AF9Ca656af840dff83E8264EcF986CA': 'chainlink', // LINK
    };

    // Start price updates
    this.startPriceUpdates();
  }

  async startPriceUpdates() {
    try {
      await this.updatePrices();
      setInterval(() => {
        this.updatePrices().catch(error => {
          logger.error('Price update failed', { error: error.message });
        });
      }, this.updateInterval);
    } catch (error) {
      logger.error('Failed to start price updates', { error: error.message });
    }
  }

  async updatePrices() {
    try {
      const tokenIds = Object.values(this.tokenMapping).join(',');
      const url = `${this.baseUrl}/simple/price`;
      
      const params = {
        ids: tokenIds,
        vs_currencies: 'usd',
        include_24hr_change: true,
        include_last_updated_at: true
      };

      if (this.apiKey) {
        params.x_cg_demo_api_key = this.apiKey;
      }

      const response = await axios.get(url, { params });
      
      // Update price cache
      for (const [tokenAddress, coinGeckoId] of Object.entries(this.tokenMapping)) {
        if (response.data[coinGeckoId]) {
          this.prices.set(tokenAddress.toLowerCase(), {
            usd: response.data[coinGeckoId].usd,
            change24h: response.data[coinGeckoId].usd_24h_change,
            lastUpdated: response.data[coinGeckoId].last_updated_at
          });
        }
      }

      this.lastUpdate = Date.now();
      logger.debug('Prices updated successfully', { 
        tokenCount: this.prices.size,
        timestamp: new Date().toISOString()
      });

    } catch (error) {
      logger.error('Failed to update prices', { 
        error: error.message,
        status: error.response?.status,
        statusText: error.response?.statusText
      });
      
      // If rate limited, wait longer before next update
      if (error.response?.status === 429) {
        logger.warn('Rate limited by CoinGecko API, extending update interval');
        setTimeout(() => this.updatePrices(), 60000); // Wait 1 minute
      }
    }
  }

  getTokenPrice(tokenAddress) {
    if (!tokenAddress) return null;
    
    const normalizedAddress = tokenAddress.toLowerCase();
    
    // Handle ETH (native token)
    if (normalizedAddress === '0x0000000000000000000000000000000000000000' || 
        normalizedAddress === 'eth') {
      return this.prices.get('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'); // WETH price
    }
    
    return this.prices.get(normalizedAddress);
  }

  async getTokenPriceByContract(tokenAddress) {
    try {
      const normalizedAddress = tokenAddress.toLowerCase();
      
      // Check cache first
      const cachedPrice = this.getTokenPrice(normalizedAddress);
      if (cachedPrice && (Date.now() - this.lastUpdate) < this.updateInterval) {
        return cachedPrice;
      }

      // If not in cache, try to fetch by contract address
      const url = `${this.baseUrl}/simple/token_price/ethereum`;
      const params = {
        contract_addresses: normalizedAddress,
        vs_currencies: 'usd'
      };

      if (this.apiKey) {
        params.x_cg_demo_api_key = this.apiKey;
      }

      const response = await axios.get(url, { params });
      
      if (response.data[normalizedAddress]) {
        const priceData = {
          usd: response.data[normalizedAddress].usd,
          change24h: null,
          lastUpdated: Date.now()
        };
        
        // Cache the result
        this.prices.set(normalizedAddress, priceData);
        
        logger.debug('Fetched price for unknown token', { 
          tokenAddress: normalizedAddress,
          price: priceData.usd
        });
        
        return priceData;
      }
      
      return null;
    } catch (error) {
      logger.error('Failed to fetch token price by contract', { 
        tokenAddress,
        error: error.message 
      });
      return null;
    }
  }

  calculateUsdValue(tokenAddress, amount, decimals = 18) {
    try {
      const priceData = this.getTokenPrice(tokenAddress);
      if (!priceData) {
        logger.debug('Price not available for token', { tokenAddress });
        return null;
      }

      // Convert amount from wei to token units
      const tokenAmount = parseFloat(amount) / Math.pow(10, decimals);
      const usdValue = tokenAmount * priceData.usd;

      return {
        usdValue,
        tokenAmount,
        price: priceData.usd,
        change24h: priceData.change24h
      };
    } catch (error) {
      logger.error('Failed to calculate USD value', { 
        tokenAddress,
        amount,
        error: error.message 
      });
      return null;
    }
  }

  async estimateEthValue(ethAmount) {
    try {
      const ethPrice = this.getTokenPrice('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2');
      if (!ethPrice) {
        logger.debug('ETH price not available');
        return null;
      }

      const ethValue = parseFloat(ethAmount) / 1e18; // Convert from wei
      const usdValue = ethValue * ethPrice.usd;

      return {
        usdValue,
        ethValue,
        price: ethPrice.usd,
        change24h: ethPrice.change24h
      };
    } catch (error) {
      logger.error('Failed to estimate ETH value', { 
        ethAmount,
        error: error.message 
      });
      return null;
    }
  }

  getAllPrices() {
    const pricesObj = {};
    for (const [address, priceData] of this.prices.entries()) {
      pricesObj[address] = priceData;
    }
    return pricesObj;
  }

  getLastUpdateTime() {
    return this.lastUpdate;
  }

  isStale() {
    return (Date.now() - this.lastUpdate) > (this.updateInterval * 2);
  }

  // Add custom token mapping
  addTokenMapping(tokenAddress, coinGeckoId) {
    this.tokenMapping[tokenAddress.toLowerCase()] = coinGeckoId;
    logger.info('Added custom token mapping', { tokenAddress, coinGeckoId });
  }

  // Get supported tokens
  getSupportedTokens() {
    return Object.keys(this.tokenMapping);
  }
}

export default PriceService;
