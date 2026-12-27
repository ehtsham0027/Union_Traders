// cPanel startup file; use the server directory as the application root.
import("./dist/index.js").catch(() => { console.error("Application startup failed. Check private configuration and migration access."); process.exit(1); });
