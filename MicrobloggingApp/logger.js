const fs = require('fs');
const path = require('path');
const { createLogger, format, transports } = require('winston');

const logsDir = path.join(__dirname, 'logs');
if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });

const logger = createLogger({
  level: 'info',
  format: format.combine(
    format.timestamp(),
    format.errors({ stack: true })
  ),
  transports: [
    // Console (human readable)
    new transports.Console({
      format: format.combine(format.colorize(), format.simple())
    }),
    // File transport with JSON lines
    new transports.File({ filename: path.join(logsDir, 'app.log'), format: format.json() })
  ],
  exitOnError: false
});

// During tests, provide a synchronous append so tests can reliably observe file logs
if (process.env.NODE_ENV === 'test') {
  const writeSync = (level, msg, meta) => {
    try {
      const payload = { level, message: msg, ...meta, timestamp: new Date().toISOString() };
      fs.appendFileSync(path.join(logsDir, 'app.log'), JSON.stringify(payload) + '\n');
    } catch (e) {
      // ignore
    }
  };

  const origInfo = logger.info.bind(logger);
  logger.info = (...args) => {
    origInfo(...args);
    // args can be (message) or (message, meta) or (metaObject)
    let msg = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].msg) || args[0] || '';
    let meta = (typeof args[1] === 'object' && args[1]) || (typeof args[0] === 'object' && args[0]) || {};
    writeSync('info', msg, meta);
  };

  const origError = logger.error.bind(logger);
  logger.error = (...args) => {
    origError(...args);
    let msg = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].msg) || args[0] || '';
    let meta = (typeof args[1] === 'object' && args[1]) || (typeof args[0] === 'object' && args[0]) || {};
    writeSync('error', msg, meta);
  };
}

module.exports = logger;