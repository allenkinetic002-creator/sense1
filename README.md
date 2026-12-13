# TokenVault — Atlassian Codegeist Multi-Chain Crypto Security App

**TokenVault** is an Atlassian Forge Custom UI application (`jira:globalPage` & `jira:issuePanel`) that combines live multi-chain token security scanning (**GoPlus Security**, **Honeypot.is**, **RugCheck**, **DeFiLlama**) with a bold collectible-card UI and 1-click **Jira Security Alert** issue creation.

## Architecture

- `manifest.yml` — Atlassian Forge Custom UI manifest (`nodejs22.x`, `permissions.external.fetch.backend` egress).
- `src/index.js` — Forge backend resolver (`@forge/resolver`, `@forge/api`, `@forge/kvs`).
- `shared/scanner/` — Unified multi-chain scanning engine, strict EVM/Solana address validators, normalized findings (`pass` / `risk` / `failed` / `unavailable`), and provider adapters.
- `static/frontend/` — React + Vite + Tailwind CSS + Lucide + Motion Custom UI.
- `server/local-server.mjs` — Local Node HTTP server mirroring Forge resolvers and connecting to Jira Cloud REST API v3 via `.env` for local development & demoing.

## Local Development

1. Install root & frontend dependencies:
   ```bash
   npm install
   npm --prefix static/frontend install
   ```
2. Configure `.env` (copy from `.env.example`).
3. Start the local API server and Vite frontend:
   ```bash
   npm run dev:server
   npm run dev:frontend
   ```
4. Run automated scanner tests:
   ```bash
   npm run test:scanner
   ```

## Deploying to Atlassian Forge

1. Build the Custom UI bundle:
   ```bash
   npm run build:frontend
   ```
2. Install Forge CLI and deploy:
   ```bash
   npm install -g @forge/cli
   forge login
   forge deploy
   forge install
   ```
