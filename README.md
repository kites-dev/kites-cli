# kites-cloud CLI

Official zero-dependency command-line interface for [kites.cloud](https://kites.cloud).

Deploy static sites, Docker containers, edge functions, and isolated PostgreSQL / MariaDB / Redis databases from your terminal or CI/CD pipeline, with built-in pre-flight security & CVE scanning.

> **Launch Offer:** Plans start at **$2.99/mo** with **30% off your first billing cycle** plus **free migration** at [kites.cloud/migrate](https://kites.cloud/migrate).

## Install

```bash
npm install -g kites-cloud
# or run without installing:
npx kites-cloud help
```

## Quick Start

```bash
# 1. Authenticate with an API token from app.kites.cloud
kites login --token kt_live_your_token_here

# Or login with email & password
kites login --email you@example.com --password "your-password"

# 2. Run a free pre-flight security & CVE scan (works without login!)
kites scan .

# 3. Deploy a static site (auto-runs npm run build if present)
kites deploy my-site .

# 4. Deploy a Docker container (auto-detected if Dockerfile exists) with Postgres + Redis
kites deploy my-api . --docker --port 8080 --db postgres --redis
```

## Commands

| Command | Description |
| :--- | :--- |
| `kites login --token <token>` | Authenticate using an API token (or set `KITES_TOKEN` in CI/CD) |
| `kites whoami` | Show the authenticated account and plan |
| `kites scan [dir]` | Run an instant pre-flight secret, SAST, and OSV CVE security scan |
| `kites deploy <slug> [dir]` | Deploy static site, Docker container, or edge worker |
| `kites projects` | List all projects under your account |
| `kites stats <slug>` | Show live container CPU, RAM, uptime, restarts, and Network/Disk I/O |
| `kites restart <slug>` | Gracefully restart a container (prompts for confirmation; pass `--yes` for CI) |
| `kites logs <slug>` | Fetch live container logs (`--tail 80`) |
| `kites exec <slug> "<cmd>"` | Run a one-off command inside a container (e.g. DB migrations) |
| `kites db <slug> ...` | Provision Postgres/MariaDB/Redis, list tables, or run safe SQL queries |
| `kites env <slug> [K=V ...]` | Read or update encrypted environment variables |
| `kites domains <slug> [add <host>]` | List or attach custom domains with auto-HTTPS |
| `kites audit <slug>` | View latest security grade and CWE findings |
| `kites rollback <slug> [id]` | Instantly roll back to a previous deployment |
| `kites usage` | View plan quotas and monthly usage |

## GitHub Actions Example

```yaml
- name: Deploy to kites.cloud
  env:
    KITES_TOKEN: ${{ secrets.KITES_TOKEN }}
  run: npx kites-cloud deploy my-app . --docker --port 8080
```

## License

MIT License. Copyright (c) 2026 [Kites.Dev](https://kites.dev) LLC.
