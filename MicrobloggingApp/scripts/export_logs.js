const fs = require('fs');
const path = require('path');

const logFile = path.join(__dirname, '..', 'logs', 'app.log');
const mdFile = path.join(__dirname, '..', 'logs', 'app.md');

function exportLogs() {
  if (!fs.existsSync(logFile)) {
    console.error('No log file found:', logFile);
    process.exitCode = 2;
    return;
  }

  const lines = fs.readFileSync(logFile, 'utf8').trim().split(/\r?\n/).filter(Boolean);
  const entries = lines.map(l => {
    try { return JSON.parse(l); } catch (e) { return { raw: l }; }
  });

  const mdLines = ['# Application Logs', ''];
  for (const e of entries) {
    if (e.timestamp) mdLines.push(`- **${e.timestamp}**`);
    if (e.level) mdLines.push(`  - level: ${e.level}`);
    if (e.message) mdLines.push(`  - message: ${e.message}`);
    // include any other fields
    const extras = Object.keys(e).filter(k => !['timestamp','level','message'].includes(k));
    for (const k of extras) {
      mdLines.push(`  - ${k}: \`${JSON.stringify(e[k])}\``);
    }
    mdLines.push('');
  }

  fs.writeFileSync(mdFile, mdLines.join('\n'));
  console.log('Exported logs to', mdFile);
}

if (require.main === module) exportLogs();
module.exports = { exportLogs };