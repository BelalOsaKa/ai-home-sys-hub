// Loads variables from a local .env file when present (Render sets them in its dashboard instead)
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '.env');
if (fs.existsSync(file)) process.loadEnvFile(file);
