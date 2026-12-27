// Hostinger deployment adapter: keep secrets outside the released/public files.
const config = require('dotenv').config({ path: '/home/u963318110/domains/firms.mzpospro.com/app-private/production.env' });
if (config.error) { console.error('Private production configuration is unavailable.'); process.exit(1); }
import('./dist/index.js').catch(() => { console.error('Application startup failed. Check private configuration and migration access.'); process.exit(1); });
