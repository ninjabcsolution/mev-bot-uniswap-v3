import { ethers } from 'ethers';
import { logger } from '../utils/logger.js';

class TransactionDecoder {
  constructor() {
    // Uniswap V3 Router ABI (key functions only)
    this.uniswapV3RouterABI = [
      // exactInputSingle
      {
        "inputs": [
          {
            "components": [
              {"internalType": "address", "name": "tokenIn", "type": "address"},
              {"internalType": "address", "name": "tokenOut", "type": "address"},
              {"internalType": "uint24", "name": "fee", "type": "uint24"},
              {"internalType": "address", "name": "recipient", "type": "address"},
              {"internalType": "uint256", "name": "deadline", "type": "uint256"},
              {"internalType": "uint256", "name": "amountIn", "type": "uint256"},
              {"internalType": "uint256", "name": "amountOutMinimum", "type": "uint256"},
              {"internalType": "uint160", "name": "sqrtPriceLimitX96", "type": "uint160"}
            ],
            "internalType": "struct ISwapRouter.ExactInputSingleParams",
            "name": "params",
            "type": "tuple"
          }
        ],
        "name": "exactInputSingle",
        "outputs": [{"internalType": "uint256", "name": "amountOut", "type": "uint256"}],
        "stateMutability": "payable",
        "type": "function"
      },
      // exactOutputSingle
      {
        "inputs": [
          {
            "components": [
              {"internalType": "address", "name": "tokenIn", "type": "address"},
              {"internalType": "address", "name": "tokenOut", "type": "address"},
              {"internalType": "uint24", "name": "fee", "type": "uint24"},
              {"internalType": "address", "name": "recipient", "type": "address"},
              {"internalType": "uint256", "name": "deadline", "type": "uint256"},
              {"internalType": "uint256", "name": "amountOut", "type": "uint256"},
              {"internalType": "uint256", "name": "amountInMaximum", "type": "uint256"},
              {"internalType": "uint160", "name": "sqrtPriceLimitX96", "type": "uint160"}
            ],
            "internalType": "struct ISwapRouter.ExactOutputSingleParams",
            "name": "params",
            "type": "tuple"
          }
        ],
        "name": "exactOutputSingle",
        "outputs": [{"internalType": "uint256", "name": "amountIn", "type": "uint256"}],
        "stateMutability": "payable",
        "type": "function"
      },
      // exactInput (multi-hop)
      {
        "inputs": [
          {
            "components": [
              {"internalType": "bytes", "name": "path", "type": "bytes"},
              {"internalType": "address", "name": "recipient", "type": "address"},
              {"internalType": "uint256", "name": "deadline", "type": "uint256"},
              {"internalType": "uint256", "name": "amountIn", "type": "uint256"},
              {"internalType": "uint256", "name": "amountOutMinimum", "type": "uint256"}
            ],
            "internalType": "struct ISwapRouter.ExactInputParams",
            "name": "params",
            "type": "tuple"
          }
        ],
        "name": "exactInput",
        "outputs": [{"internalType": "uint256", "name": "amountOut", "type": "uint256"}],
        "stateMutability": "payable",
        "type": "function"
      },
      // exactOutput (multi-hop)
      {
        "inputs": [
          {
            "components": [
              {"internalType": "bytes", "name": "path", "type": "bytes"},
              {"internalType": "address", "name": "recipient", "type": "address"},
              {"internalType": "uint256", "name": "deadline", "type": "uint256"},
              {"internalType": "uint256", "name": "amountOut", "type": "uint256"},
              {"internalType": "uint256", "name": "amountInMaximum", "type": "uint256"}
            ],
            "internalType": "struct ISwapRouter.ExactOutputParams",
            "name": "params",
            "type": "tuple"
          }
        ],
        "name": "exactOutput",
        "outputs": [{"internalType": "uint256", "name": "amountIn", "type": "uint256"}],
        "stateMutability": "payable",
        "type": "function"
      },
      // multicall
      {
        "inputs": [
          {"internalType": "bytes[]", "name": "data", "type": "bytes[]"}
        ],
        "name": "multicall",
        "outputs": [{"internalType": "bytes[]", "name": "results", "type": "bytes[]"}],
        "stateMutability": "payable",
        "type": "function"
      }
    ];

    // Uniswap V3 Pool ABI (swap function)
    this.uniswapV3PoolABI = [
      {
        "inputs": [
          {"internalType": "address", "name": "recipient", "type": "address"},
          {"internalType": "bool", "name": "zeroForOne", "type": "bool"},
          {"internalType": "int256", "name": "amountSpecified", "type": "int256"},
          {"internalType": "uint160", "name": "sqrtPriceLimitX96", "type": "uint160"},
          {"internalType": "bytes", "name": "data", "type": "bytes"}
        ],
        "name": "swap",
        "outputs": [
          {"internalType": "int256", "name": "amount0", "type": "int256"},
          {"internalType": "int256", "name": "amount1", "type": "int256"}
        ],
        "stateMutability": "nonpayable",
        "type": "function"
      }
    ];

    this.routerInterface = new ethers.Interface(this.uniswapV3RouterABI);
    this.poolInterface = new ethers.Interface(this.uniswapV3PoolABI);

    // Function signatures
    this.functionSignatures = {
      '0x414bf389': 'exactInputSingle',
      '0xdb3e2198': 'exactOutputSingle', 
      '0xc04b8d59': 'exactInput',
      '0xf28c0498': 'exactOutput',
      '0xac9650d8': 'multicall',
      '0x128acb08': 'swap' // Pool direct swap
    };

    // WETH address
    this.WETH_ADDRESS = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2';
  }

  isUniswapV3Transaction(transaction) {
    try {
      const { to, data } = transaction;
      
      if (!to || !data || data.length < 10) {
        return false;
      }

      // Check if it's a known Uniswap V3 router or pool
      const signature = data.slice(0, 10);
      return this.functionSignatures.hasOwnProperty(signature);
    } catch (error) {
      logger.debug('Error checking if Uniswap V3 transaction', { error: error.message });
      return false;
    }
  }

  decodeTransaction(transaction) {
    try {
      const { to, data, value } = transaction;
      
      if (!this.isUniswapV3Transaction(transaction)) {
        return null;
      }

      const signature = data.slice(0, 10);
      const functionName = this.functionSignatures[signature];

      if (!functionName) {
        return null;
      }

      let decodedData;
      try {
        decodedData = this.routerInterface.parseTransaction({ data, value });
      } catch (routerError) {
        // Try pool interface if router fails
        try {
          decodedData = this.poolInterface.parseTransaction({ data, value });
        } catch (poolError) {
          logger.debug('Failed to decode with both interfaces', { 
            routerError: routerError.message,
            poolError: poolError.message,
            signature 
          });
          return null;
        }
      }

      const result = {
        functionName,
        functionSignature: signature,
        to,
        value: value || '0',
        args: decodedData.args,
        fragment: decodedData.fragment
      };

      // Parse specific function types
      switch (functionName) {
        case 'exactInputSingle':
          return this.parseExactInputSingle(result);
        case 'exactOutputSingle':
          return this.parseExactOutputSingle(result);
        case 'exactInput':
          return this.parseExactInput(result);
        case 'exactOutput':
          return this.parseExactOutput(result);
        case 'multicall':
          return this.parseMulticall(result, transaction);
        case 'swap':
          return this.parsePoolSwap(result);
        default:
          return result;
      }
    } catch (error) {
      logger.error('Failed to decode transaction', { 
        error: error.message,
        txHash: transaction.hash 
      });
      return null;
    }
  }

  parseExactInputSingle(decodedTx) {
    try {
      const params = decodedTx.args[0];
      
      return {
        ...decodedTx,
        swapType: 'exactInputSingle',
        tokenIn: params.tokenIn,
        tokenOut: params.tokenOut,
        fee: params.fee.toString(),
        recipient: params.recipient,
        amountIn: params.amountIn.toString(),
        amountOutMinimum: params.amountOutMinimum.toString(),
        deadline: params.deadline.toString(),
        isEthSwap: this.isEthInvolved(params.tokenIn, params.tokenOut, decodedTx.value)
      };
    } catch (error) {
      logger.error('Failed to parse exactInputSingle', { error: error.message });
      return decodedTx;
    }
  }

  parseExactOutputSingle(decodedTx) {
    try {
      const params = decodedTx.args[0];
      
      return {
        ...decodedTx,
        swapType: 'exactOutputSingle',
        tokenIn: params.tokenIn,
        tokenOut: params.tokenOut,
        fee: params.fee.toString(),
        recipient: params.recipient,
        amountOut: params.amountOut.toString(),
        amountInMaximum: params.amountInMaximum.toString(),
        deadline: params.deadline.toString(),
        isEthSwap: this.isEthInvolved(params.tokenIn, params.tokenOut, decodedTx.value)
      };
    } catch (error) {
      logger.error('Failed to parse exactOutputSingle', { error: error.message });
      return decodedTx;
    }
  }

  parseExactInput(decodedTx) {
    try {
      const params = decodedTx.args[0];
      const pathInfo = this.decodePath(params.path);
      
      return {
        ...decodedTx,
        swapType: 'exactInput',
        path: params.path,
        pathDecoded: pathInfo,
        tokenIn: pathInfo.tokenIn,
        tokenOut: pathInfo.tokenOut,
        recipient: params.recipient,
        amountIn: params.amountIn.toString(),
        amountOutMinimum: params.amountOutMinimum.toString(),
        deadline: params.deadline.toString(),
        isEthSwap: this.isEthInvolved(pathInfo.tokenIn, pathInfo.tokenOut, decodedTx.value)
      };
    } catch (error) {
      logger.error('Failed to parse exactInput', { error: error.message });
      return decodedTx;
    }
  }

  parseExactOutput(decodedTx) {
    try {
      const params = decodedTx.args[0];
      const pathInfo = this.decodePath(params.path);
      
      return {
        ...decodedTx,
        swapType: 'exactOutput',
        path: params.path,
        pathDecoded: pathInfo,
        tokenIn: pathInfo.tokenIn,
        tokenOut: pathInfo.tokenOut,
        recipient: params.recipient,
        amountOut: params.amountOut.toString(),
        amountInMaximum: params.amountInMaximum.toString(),
        deadline: params.deadline.toString(),
        isEthSwap: this.isEthInvolved(pathInfo.tokenIn, pathInfo.tokenOut, decodedTx.value)
      };
    } catch (error) {
      logger.error('Failed to parse exactOutput', { error: error.message });
      return decodedTx;
    }
  }

  parseMulticall(decodedTx, originalTx) {
    try {
      const calls = decodedTx.args[0];
      const decodedCalls = [];
      
      for (const callData of calls) {
        try {
          const subTx = { ...originalTx, data: callData };
          const decoded = this.decodeTransaction(subTx);
          if (decoded) {
            decodedCalls.push(decoded);
          }
        } catch (error) {
          logger.debug('Failed to decode multicall sub-transaction', { error: error.message });
        }
      }
      
      return {
        ...decodedTx,
        swapType: 'multicall',
        calls: decodedCalls,
        callCount: calls.length
      };
    } catch (error) {
      logger.error('Failed to parse multicall', { error: error.message });
      return decodedTx;
    }
  }

  parsePoolSwap(decodedTx) {
    try {
      const [recipient, zeroForOne, amountSpecified, sqrtPriceLimitX96, data] = decodedTx.args;
      
      return {
        ...decodedTx,
        swapType: 'poolSwap',
        recipient,
        zeroForOne,
        amountSpecified: amountSpecified.toString(),
        sqrtPriceLimitX96: sqrtPriceLimitX96.toString(),
        callbackData: data
      };
    } catch (error) {
      logger.error('Failed to parse pool swap', { error: error.message });
      return decodedTx;
    }
  }

  decodePath(pathBytes) {
    try {
      // Uniswap V3 path encoding: token0 (20 bytes) + fee (3 bytes) + token1 (20 bytes) + ...
      const path = pathBytes.slice(2); // Remove 0x prefix
      const tokens = [];
      const fees = [];
      
      let offset = 0;
      while (offset < path.length) {
        // Extract token address (20 bytes = 40 hex chars)
        const token = '0x' + path.slice(offset, offset + 40);
        tokens.push(token);
        offset += 40;
        
        // Extract fee if not at the end (3 bytes = 6 hex chars)
        if (offset < path.length) {
          const fee = parseInt(path.slice(offset, offset + 6), 16);
          fees.push(fee);
          offset += 6;
        }
      }
      
      return {
        tokens,
        fees,
        tokenIn: tokens[0],
        tokenOut: tokens[tokens.length - 1],
        hops: tokens.length - 1
      };
    } catch (error) {
      logger.error('Failed to decode path', { error: error.message });
      return { tokens: [], fees: [], tokenIn: null, tokenOut: null, hops: 0 };
    }
  }

  isEthInvolved(tokenIn, tokenOut, value) {
    const hasEthValue = value && value !== '0';
    const hasWeth = tokenIn === this.WETH_ADDRESS || tokenOut === this.WETH_ADDRESS;
    return hasEthValue || hasWeth;
  }

  getSwapAmount(decodedTx) {
    try {
      switch (decodedTx.swapType) {
        case 'exactInputSingle':
        case 'exactInput':
          return {
            type: 'input',
            amount: decodedTx.amountIn,
            token: decodedTx.tokenIn
          };
        case 'exactOutputSingle':
        case 'exactOutput':
          return {
            type: 'output',
            amount: decodedTx.amountOut || decodedTx.amountInMaximum,
            token: decodedTx.tokenOut || decodedTx.tokenIn
          };
        case 'poolSwap':
          return {
            type: 'specified',
            amount: Math.abs(decodedTx.amountSpecified),
            token: null // Would need pool info to determine
          };
        default:
          return null;
      }
    } catch (error) {
      logger.error('Failed to get swap amount', { error: error.message });
      return null;
    }
  }

  // Helper to extract the primary swap from multicall
  extractPrimarySwap(decodedTx) {
    if (decodedTx.swapType === 'multicall' && decodedTx.calls && decodedTx.calls.length > 0) {
      // Find the first actual swap call
      const swapCall = decodedTx.calls.find(call => 
        call.swapType && call.swapType !== 'multicall'
      );
      return swapCall || decodedTx.calls[0];
    }
    return decodedTx;
  }
}

export default TransactionDecoder;
