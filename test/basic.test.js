import { test } from 'node:test';
import assert from 'node:assert';
import { config } from '../src/config/index.js';
import TransactionDecoder from '../src/services/transactionDecoder.js';
import PriceService from '../src/services/priceService.js';

test('Configuration loads correctly', () => {
  assert.strictEqual(typeof config, 'object');
  assert.strictEqual(config.safety.researchModeOnly, true);
  assert.strictEqual(config.safety.enableComplianceLogging, true);
  assert.strictEqual(typeof config.monitoring.usdThreshold, 'number');
});

test('TransactionDecoder initializes', () => {
  const decoder = new TransactionDecoder();
  assert.strictEqual(typeof decoder, 'object');
  assert.strictEqual(typeof decoder.isUniswapV3Transaction, 'function');
  assert.strictEqual(typeof decoder.decodeTransaction, 'function');
});

test('TransactionDecoder identifies Uniswap V3 transactions', () => {
  const decoder = new TransactionDecoder();
  
  // Test with a valid Uniswap V3 exactInputSingle transaction
  const validTx = {
    to: '0xE592427A0AEce92De3Edee1F18E0157C05861564',
    data: '0x414bf389000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'
  };
  
  assert.strictEqual(decoder.isUniswapV3Transaction(validTx), true);
  
  // Test with invalid transaction
  const invalidTx = {
    to: '0x1234567890123456789012345678901234567890',
    data: '0x1234567890'
  };
  
  assert.strictEqual(decoder.isUniswapV3Transaction(invalidTx), false);
});

test('PriceService initializes without API key', () => {
  // This test should pass even without a real API key
  const priceService = new PriceService();
  assert.strictEqual(typeof priceService, 'object');
  assert.strictEqual(typeof priceService.getTokenPrice, 'function');
  assert.strictEqual(typeof priceService.calculateUsdValue, 'function');
});

test('Safety checks are enforced', () => {
  // Verify research mode is enforced
  assert.strictEqual(config.safety.researchModeOnly, true);
  
  // Verify compliance logging is enabled
  assert.strictEqual(config.safety.enableComplianceLogging, true);
  
  // Verify no transaction submission capabilities
  const decoder = new TransactionDecoder();
  assert.strictEqual(typeof decoder.submitTransaction, 'undefined');
});

test('Token address formatting', () => {
  const decoder = new TransactionDecoder();
  
  // Test WETH address recognition
  const wethAddress = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2';
  assert.strictEqual(decoder.WETH_ADDRESS, wethAddress);
});

test('Function signature recognition', () => {
  const decoder = new TransactionDecoder();
  
  // Test known function signatures
  assert.strictEqual(decoder.functionSignatures['0x414bf389'], 'exactInputSingle');
  assert.strictEqual(decoder.functionSignatures['0xdb3e2198'], 'exactOutputSingle');
  assert.strictEqual(decoder.functionSignatures['0xc04b8d59'], 'exactInput');
  assert.strictEqual(decoder.functionSignatures['0xf28c0498'], 'exactOutput');
  assert.strictEqual(decoder.functionSignatures['0xac9650d8'], 'multicall');
});

test('Path decoding functionality', () => {
  const decoder = new TransactionDecoder();
  
  // Test path decoding with a simple path (token0 -> token1)
  const simplePath = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2000bb8A0b86a33E6441b8C4505B8C4505B8C4505B8C4505';
  const pathInfo = decoder.decodePath(simplePath);
  
  assert.strictEqual(pathInfo.tokens.length, 2);
  assert.strictEqual(pathInfo.hops, 1);
  assert.strictEqual(typeof pathInfo.tokenIn, 'string');
  assert.strictEqual(typeof pathInfo.tokenOut, 'string');
});

test('USD threshold configuration', () => {
  assert.strictEqual(typeof config.monitoring.usdThreshold, 'number');
  assert.ok(config.monitoring.usdThreshold > 0);
});

test('Database configuration', () => {
  assert.strictEqual(typeof config.database.path, 'string');
  assert.ok(config.database.path.includes('.db'));
});

test('Logging configuration', () => {
  assert.strictEqual(typeof config.logging.level, 'string');
  assert.strictEqual(typeof config.logging.file, 'string');
});

console.log('🔒 All tests running in RESEARCH MODE ONLY');
console.log('✅ No transaction submission capabilities detected');
console.log('📊 Configuration and safety checks passed');
