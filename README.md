# Union Traders Business Suite

Multi-firm billing and document management built with React, TypeScript, Vite,
Express, Knex and MariaDB/MySQL.

- [Documentation index](docs/README.md)
- [Local setup and verification](docs/GETTING_STARTED.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Server operations](server/README.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Implementation, verification and deployment reports](docs/reports/)

Run `npm install`, configure your local environment as described in the setup
guide, then run `npm run dev`. Use `npm run build` for the production build.

Deployment and rollback packages remain under `artifacts/releases/`. Older local
project ZIPs are retained under `artifacts/archives/`. Private data and environment
files must remain outside source control and deployment archives.
