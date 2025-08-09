import winston from 'winston';
import { config } from '../config/index.js';
import { mkdirSync } from 'fs';
import { dirname } from 'path';

// Ensure log directory exists
const logDir = dirname(config.logging.file);
mkdirSync(logDir, { recursive: true });

// Custom format for compliance logging
const complianceFormat = winston.format.combine(
  winston.format.timestamp(),
  winston.format.errors({ stack: true }),
  winston.format.json(),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    const logEntry = {
      timestamp,
      level,
      message,
      mode: 'RESEARCH_ONLY',
      compliance: true,
      ...meta
    };
    return JSON.stringify(logEntry);
  })
);

// Create logger instance
export const logger = winston.createLogger({
  level: config.logging.level,
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  defaultMeta: { 
    service: 'uniswap-mempool-monitor',
    mode: 'RESEARCH_ONLY'
  },
  transports: [
    // File transport for all logs
    new winston.transports.File({ 
      filename: config.logging.file,
      maxsize: 10485760, // 10MB
      maxFiles: 5,
      tailable: true
    }),
    
    // Console transport for development
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple(),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
          const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
          return `${timestamp} [${level}]: ${message} ${metaStr}`;
        })
      )
    })
  ]
});

// Compliance logger for audit trail
export const complianceLogger = winston.createLogger({
  level: 'info',
  format: complianceFormat,
  transports: [
    new winston.transports.File({ 
      filename: config.logging.file.replace('.log', '-compliance.log'),
      maxsize: 10485760, // 10MB
      maxFiles: 10,
      tailable: true
    })
  ]
});

// Safety check logging
logger.info('Logger initialized', {
  researchMode: config.safety.researchModeOnly,
  complianceLogging: config.safety.enableComplianceLogging,
  logLevel: config.logging.level
});

if (config.safety.researchModeOnly) {
  logger.warn('🔒 RESEARCH MODE ACTIVE - Transaction submission disabled for safety');
}

export default logger;
