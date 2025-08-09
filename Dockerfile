FROM node:18-alpine

# Set working directory
WORKDIR /app

# Install system dependencies
RUN apk add --no-cache \
    python3 \
    make \
    g++ \
    sqlite

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --only=production

# Copy source code
COPY src/ ./src/

# Create directories for data and logs
RUN mkdir -p data logs

# Set environment variables
ENV NODE_ENV=production
ENV RESEARCH_MODE_ONLY=true
ENV ENABLE_COMPLIANCE_LOGGING=true

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD node -e "require('http').get('http://localhost:3000/health', (res) => { process.exit(res.statusCode === 200 ? 0 : 1) })"

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S monitor -u 1001 -G nodejs

# Change ownership of app directory
RUN chown -R monitor:nodejs /app

# Switch to non-root user
USER monitor

# Start the application
CMD ["npm", "start"]
