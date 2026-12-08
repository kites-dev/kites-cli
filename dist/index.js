#!/usr/bin/env node
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { collectDirectoryFiles } from "./bundle.js";
import { loadConfig, saveConfig } from "./config.js";
const CLI_VERSION = "0.2.0";
function autoBuildIfNeeded(dir, skipBuild) {
    const absDir = path.resolve(dir);
    const pkgPath = path.join(absDir, "package.json");
    if (skipBuild || !fs.existsSync(pkgPath))
        return absDir;
    try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
        if (pkg.scripts?.build) {
            console.error("Detected package.json build script - running `npm run build`...");
            execSync("npm run build", { cwd: absDir, stdio: "inherit" });
            for (const candidate of ["dist", "build", "out", ".output/public"]) {
                const full = path.join(absDir, candidate);
                if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
                    console.error(`Deploying build output from ./${candidate}`);
                    return full;
                }
            }
        }
    }
    catch (err) {
        throw new Error(`Auto-build failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    return absDir;
}
function parseArgs(argv) {
    const positional = [];
    const flags = {};
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === "-y") {
            flags.yes = true;
        }
        else if (arg === "-v" || arg === "--version") {
            flags.version = true;
        }
        else if (arg === "-h") {
            flags.help = true;
        }
        else if (arg.startsWith("--")) {
            const eq = arg.indexOf("=");
            if (eq !== -1) {
                flags[arg.slice(2, eq)] = arg.slice(eq + 1);
            }
            else {
                const key = arg.slice(2);
                const next = argv[i + 1];
                if (!next || next.startsWith("-")) {
                    flags[key] = true;
                }
                else {
                    flags[key] = next;
                    i++;
                }
            }
        }
        else {
            positional.push(arg);
        }
    }
    return { positional, flags };
}
function fmtUptime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0)
        return `${d}d ${h}h ${m}m`;
    if (h > 0)
        return `${h}h ${m}m`;
    if (m > 0)
        return `${m}m ${s % 60}s`;
    return `${s}s`;
}
async function apiRequest(reqPath, init = {}, requireAuth = true) {
    const config = loadConfig();
    if (requireAuth && !config.token) {
        throw new Error("Not logged in. Run `kites login --token <kt_live_...>` or `kites login --email you@example.com --password <pass>` (or set KITES_TOKEN).");
    }
    const headers = new Headers(init.headers);
    if (config.token)
        headers.set("Authorization", `Bearer ${config.token}`);
    if (init.body && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
    }
    const res = await fetch(`${config.apiUrl.replace(/\/+$/, "")}${reqPath}`, {
        ...init,
        headers,
    });
    const data = (await res.json().catch(() => ({ raw: "Non-JSON response" })));
    return { ok: res.ok, status: res.status, data };
}
function printHelp() {
    console.log(`kites.cloud CLI v${CLI_VERSION} - Deploy static sites, Docker containers, and managed databases

Usage:
  kites login --token <kt_live_...> [--api <url>]
  kites login --email <email> --password <password> [--api <url>]
  kites whoami [--json]

  kites scan [dir] [--json]
  kites deploy <slug> [dir] [options]
    --docker                       Deploy as a Docker container (auto-detected if Dockerfile exists)
    --preset <wordpress|php|python|docker>
    --port <number>                Container HTTP port (default 8080 for docker, 80 for php/wp)
    --db <postgres|mariadb>        Auto-provision isolated database & inject DATABASE_URL
    --redis                        Auto-provision isolated Redis 7 & inject REDIS_URL
    --worker <file.js>             Deploy a JS/TS edge worker
    --static                       Force static deployment even if Dockerfile exists
    --no-build                     Skip auto npm run build
    --allow-critical-override      Override critical security block (requires explicit approval)

  kites projects [--json]
  kites stats <slug> [--json]
  kites restart <slug> [--yes] [--json]
  kites logs <slug> [--tail 80] [--json]
  kites exec <slug> "<command>" [--json]
  kites env <slug> [KEY=VALUE ...] [--json]
  kites domains <slug> [add <hostname>] [--json]
  kites db <slug> [info | provision <postgres|mariadb|redis> | tables [engine] | query "<sql>"] [--json]
  kites audit <slug> [--json]
  kites rollback <slug> [deploymentId] [--json]
  kites usage [--json]

Environment variables:
  KITES_TOKEN    API token for CI/CD (overrides ~/.kites/config.json)
  KITES_API_URL  Custom API base URL (default: https://api.kites.cloud)
`);
}
async function main() {
    const { positional, flags } = parseArgs(process.argv.slice(2));
    const cmd = positional[0];
    const asJson = Boolean(flags.json);
    if (flags.version) {
        console.log(CLI_VERSION);
        return;
    }
    if (!cmd || cmd === "help" || flags.help) {
        printHelp();
        return;
    }
    if (cmd === "login") {
        const existing = loadConfig();
        const apiUrl = typeof flags.api === "string" ? flags.api : existing.apiUrl;
        const tokenFlag = typeof flags.token === "string" ? flags.token.trim() : "";
        if (tokenFlag) {
            saveConfig({ ...existing, apiUrl, token: tokenFlag });
            const who = await apiRequest("/v1/auth/whoami");
            if (!who.ok) {
                console.error("Invalid token:", JSON.stringify(who.data, null, 2));
                process.exit(1);
            }
            const user = (who.data.user || {});
            saveConfig({ apiUrl, token: tokenFlag, email: user.email });
            if (asJson) {
                console.log(JSON.stringify({ ok: true, email: user.email, apiUrl }, null, 2));
            }
            else {
                console.log(`Authenticated as ${user.email || "API token user"} (${apiUrl})`);
            }
            return;
        }
        const email = typeof flags.email === "string" ? flags.email.trim() : "";
        const password = typeof flags.password === "string" ? flags.password : "";
        if (!email || !password) {
            throw new Error("Provide --token <kt_live_...> (recommended from app.kites.cloud) OR --email <email> --password <password>.");
        }
        saveConfig({ ...existing, apiUrl });
        const res = await apiRequest("/v1/auth/login", {
            method: "POST",
            body: JSON.stringify({ email, password }),
        }, false);
        if (!res.ok) {
            console.error(JSON.stringify(res.data, null, 2));
            process.exit(1);
        }
        const token = String(res.data.token || "");
        const user = (res.data.user || {});
        saveConfig({ apiUrl, token, email: user.email || email });
        if (asJson) {
            console.log(JSON.stringify({ ok: true, email: user.email || email, apiUrl }, null, 2));
        }
        else {
            console.log(`Authenticated as ${user.email || email} (${apiUrl})`);
        }
        return;
    }
    if (cmd === "whoami") {
        const res = await apiRequest("/v1/auth/whoami");
        if (asJson) {
            console.log(JSON.stringify(res.data, null, 2));
        }
        else if (res.ok) {
            const u = (res.data.user || res.data);
            console.log(`User: ${u.name ? `${u.name} <${u.email}>` : u.email || "unknown"} | Plan: ${u.plan || "none"}`);
        }
        else {
            console.error(JSON.stringify(res.data, null, 2));
        }
        if (!res.ok)
            process.exit(1);
        return;
    }
    if (cmd === "scan") {
        const dir = positional[1] || ".";
        const files = collectDirectoryFiles(dir);
        const mcpUrl = process.env.KITES_MCP_URL || "https://mcp.kites.cloud/mcp";
        const res = await fetch(mcpUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                jsonrpc: "2.0",
                id: 1,
                method: "tools/call",
                params: {
                    name: "scan_files_security",
                    arguments: { files },
                },
            }),
        });
        const rpc = (await res.json().catch(() => null));
        if (!res.ok || !rpc?.result?.content?.[0]?.text) {
            throw new Error(rpc?.error?.message || "Security scan request failed");
        }
        const report = JSON.parse(rpc.result.content[0].text);
        if (asJson) {
            console.log(JSON.stringify(report, null, 2));
        }
        else {
            console.log(`kites.cloud Security Scan (${report.filesScanned} files)`);
            console.log(`Score: ${report.score}/100 (Grade ${report.grade}) | Blocked: ${report.blocked}`);
            for (const f of report.findings || []) {
                console.log(`  [${f.severity.toUpperCase()}] ${f.ruleId} ${f.file}${f.line ? `:${f.line}` : ""} - ${f.message}`);
                console.log(`    Fix: ${f.remediation}`);
            }
        }
        if (report.blocked)
            process.exit(2);
        return;
    }
    if (cmd === "deploy") {
        const slug = positional[1];
        const dir = positional[2] || ".";
        if (!slug) {
            throw new Error("Usage: kites deploy <slug> [dir] [--docker] [--preset <p>] [--port <n>] [--db postgres|mariadb] [--redis]");
        }
        const absDir = path.resolve(dir);
        const dockerfilePath = path.join(absDir, "Dockerfile");
        const hasDockerfile = fs.existsSync(dockerfilePath);
        const forceStatic = Boolean(flags.static);
        const presetFlag = typeof flags.preset === "string" ? flags.preset : undefined;
        const isContainer = !forceStatic && (Boolean(flags.docker) || Boolean(presetFlag) || hasDockerfile);
        let payload;
        if (typeof flags.worker === "string") {
            const workerScript = fs.readFileSync(path.resolve(flags.worker), "utf8");
            payload = {
                runtime: "worker",
                workerScript,
                files: [],
                allowCriticalOverride: Boolean(flags["allow-critical-override"]),
                source: "cli",
            };
        }
        else if (isContainer) {
            const files = fs.existsSync(absDir) ? collectDirectoryFiles(absDir) : [];
            const dockerfile = hasDockerfile ? fs.readFileSync(dockerfilePath, "utf8") : undefined;
            payload = {
                runtime: "container",
                preset: presetFlag || "docker",
                dockerfile,
                containerPort: typeof flags.port === "string" ? Number(flags.port) : undefined,
                database: typeof flags.db === "string" ? flags.db : undefined,
                redis: Boolean(flags.redis),
                files,
                allowCriticalOverride: Boolean(flags["allow-critical-override"]),
                source: "cli",
            };
            if (!asJson) {
                console.error(`Deploying container (${String(payload.preset)}) to ${slug}.kites.page...`);
            }
        }
        else {
            const targetDir = autoBuildIfNeeded(dir, Boolean(flags["no-build"]));
            const files = collectDirectoryFiles(targetDir);
            payload = {
                runtime: "static",
                files,
                allowCriticalOverride: Boolean(flags["allow-critical-override"]),
                source: "cli",
            };
        }
        const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/deploy`, {
            method: "POST",
            body: JSON.stringify(payload),
        });
        if (asJson) {
            console.log(JSON.stringify(res.data, null, 2));
        }
        else if (res.ok) {
            const data = res.data;
            console.log(`Deployed to ${data.url || `https://${slug}.kites.page`}`);
            if (data.deployment) {
                console.log(`Deployment: ${data.deployment.id} | Security: Grade ${data.deployment.securityGrade} (${data.deployment.securityScore}/100)`);
            }
        }
        else {
            console.error("Deploy blocked/failed:");
            console.error(JSON.stringify(res.data, null, 2));
        }
        if (!res.ok)
            process.exit(1);
        return;
    }
    if (cmd === "projects") {
        const res = await apiRequest("/v1/projects");
        if (asJson) {
            console.log(JSON.stringify(res.data, null, 2));
        }
        else if (res.ok) {
            const list = (res.data.projects || []);
            if (list.length === 0) {
                console.log("No projects yet. Run `kites deploy <slug> .` to deploy your first site.");
            }
            else {
                for (const p of list) {
                    console.log(`${p.slug.padEnd(24)} ${String(p.runtime || "static").padEnd(10)} ${String(p.status || "").padEnd(10)} https://${p.slug}.kites.page`);
                }
            }
        }
        else {
            console.error(JSON.stringify(res.data, null, 2));
        }
        if (!res.ok)
            process.exit(1);
        return;
    }
    if (cmd === "stats") {
        const slug = positional[1];
        if (!slug)
            throw new Error("Usage: kites stats <slug>");
        const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/stats`);
        if (asJson) {
            console.log(JSON.stringify(res.data, null, 2));
        }
        else if (res.ok) {
            const d = res.data;
            if (d.runtime !== "container") {
                console.log(`${slug}.kites.page (${String(d.runtime || "static")}) - Status: ${String(d.status || "active")}`);
            }
            else if (!d.exists) {
                console.log(`${slug}.kites.page - Container not running`);
            }
            else {
                console.log(`${slug}.kites.page (${d.running ? "Running" : String(d.status)})`);
                console.log(`  Uptime:    ${fmtUptime(Number(d.uptimeSeconds || 0))} (${Number(d.restartCount || 0)} restarts)`);
                console.log(`  CPU:       ${Number(d.cpuPercent || 0).toFixed(1)}%${d.cpuLimitCores ? ` / ${d.cpuLimitCores} vCPU` : ""} (PIDs: ${Number(d.pids || 0)})`);
                console.log(`  Memory:    ${d.memoryUsedMb} / ${d.memoryLimitMb} MB (${d.memoryPercent}%)`);
                console.log(`  Network:   ${String(d.netIO || "-")}`);
                console.log(`  Disk I/O:  ${String(d.blockIO || "-")}`);
            }
        }
        else {
            console.error(JSON.stringify(res.data, null, 2));
        }
        if (!res.ok)
            process.exit(1);
        return;
    }
    if (cmd === "restart") {
        const slug = positional[1];
        if (!slug)
            throw new Error("Usage: kites restart <slug> [--yes]");
        if (!flags.yes) {
            const rl = readline.createInterface({ input, output });
            const ans = await rl.question(`Restarting ${slug}.kites.page will briefly stop the container and may cause temporary site downtime. Continue? [y/N] `);
            rl.close();
            if (ans.trim().toLowerCase() !== "y" && ans.trim().toLowerCase() !== "yes") {
                console.log("Cancelled.");
                return;
            }
        }
        const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/restart`, { method: "POST" });
        if (asJson) {
            console.log(JSON.stringify(res.data, null, 2));
        }
        else if (res.ok) {
            console.log(`Restarted container for ${slug}.kites.page.`);
        }
        else {
            console.error(JSON.stringify(res.data, null, 2));
        }
        if (!res.ok)
            process.exit(1);
        return;
    }
    if (cmd === "logs") {
        const slug = positional[1];
        if (!slug)
            throw new Error("Usage: kites logs <slug> [--tail 80]");
        const tail = Number(flags.tail || 80);
        const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/container-logs?tail=${tail}`);
        if (asJson) {
            console.log(JSON.stringify(res.data, null, 2));
        }
        else if (res.ok) {
            const text = String(res.data.logs || "").trim();
            console.log(text || "(no container logs)");
        }
        else {
            console.error(JSON.stringify(res.data, null, 2));
        }
        if (!res.ok)
            process.exit(1);
        return;
    }
    if (cmd === "exec") {
        const slug = positional[1];
        const command = positional.slice(2).join(" ").trim();
        if (!slug || !command)
            throw new Error('Usage: kites exec <slug> "<command>"');
        const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/exec`, {
            method: "POST",
            body: JSON.stringify({ command }),
        });
        if (asJson) {
            console.log(JSON.stringify(res.data, null, 2));
        }
        else if (res.ok) {
            if (res.data.stdout)
                process.stdout.write(String(res.data.stdout));
            if (res.data.stderr)
                process.stderr.write(String(res.data.stderr));
            if (Number(res.data.exitCode || 0) !== 0)
                process.exit(Number(res.data.exitCode));
        }
        else {
            console.error(JSON.stringify(res.data, null, 2));
        }
        if (!res.ok)
            process.exit(1);
        return;
    }
    if (cmd === "db") {
        const slug = positional[1];
        const sub = positional[2] || "info";
        if (!slug)
            throw new Error('Usage: kites db <slug> [info | provision <postgres|mariadb|redis> | tables [engine] | query "<sql>"]');
        if (sub === "info") {
            const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/db/info`);
            console.log(JSON.stringify(res.data, null, 2));
            if (!res.ok)
                process.exit(1);
            return;
        }
        if (sub === "provision") {
            const engine = positional[3];
            if (!engine)
                throw new Error("Usage: kites db <slug> provision <postgres|mariadb|redis>");
            const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/db/provision`, {
                method: "POST",
                body: JSON.stringify({ engine }),
            });
            console.log(JSON.stringify(res.data, null, 2));
            if (!res.ok)
                process.exit(1);
            return;
        }
        if (sub === "tables") {
            const engine = positional[3] || (typeof flags.engine === "string" ? flags.engine : "postgres");
            const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/db/tables?engine=${encodeURIComponent(engine)}`);
            console.log(JSON.stringify(res.data, null, 2));
            if (!res.ok)
                process.exit(1);
            return;
        }
        if (sub === "query") {
            const sql = positional.slice(3).join(" ").trim();
            const engine = typeof flags.engine === "string" ? flags.engine : "postgres";
            if (!sql)
                throw new Error('Usage: kites db <slug> query "<SQL>" [--engine postgres|mariadb]');
            const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/db/query`, {
                method: "POST",
                body: JSON.stringify({ engine, sql }),
            });
            console.log(JSON.stringify(res.data, null, 2));
            if (!res.ok)
                process.exit(1);
            return;
        }
        throw new Error(`Unknown db subcommand: ${sub}`);
    }
    if (cmd === "domains") {
        const slug = positional[1];
        const sub = positional[2];
        if (!slug)
            throw new Error("Usage: kites domains <slug> [add <hostname>]");
        if (sub === "add") {
            const hostname = positional[3];
            if (!hostname)
                throw new Error("Usage: kites domains <slug> add <hostname>");
            const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/domains`, {
                method: "POST",
                body: JSON.stringify({ hostname }),
            });
            console.log(JSON.stringify(res.data, null, 2));
            if (!res.ok)
                process.exit(1);
            return;
        }
        const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/domains`);
        console.log(JSON.stringify(res.data, null, 2));
        if (!res.ok)
            process.exit(1);
        return;
    }
    if (cmd === "audit") {
        const slug = positional[1];
        if (!slug)
            throw new Error("Usage: kites audit <slug>");
        const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/security`);
        console.log(JSON.stringify(res.data, null, 2));
        if (!res.ok)
            process.exit(1);
        return;
    }
    if (cmd === "rollback") {
        const slug = positional[1];
        const deploymentId = positional[2];
        if (!slug)
            throw new Error("Usage: kites rollback <slug> [deploymentId]");
        const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/rollback`, {
            method: "POST",
            body: JSON.stringify({ deploymentId }),
        });
        console.log(JSON.stringify(res.data, null, 2));
        if (!res.ok)
            process.exit(1);
        return;
    }
    if (cmd === "env") {
        const slug = positional[1];
        if (!slug)
            throw new Error("Usage: kites env <slug> [KEY=VALUE ...]");
        const pairs = positional.slice(2);
        if (pairs.length === 0) {
            const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/env`);
            console.log(JSON.stringify(res.data, null, 2));
            if (!res.ok)
                process.exit(1);
            return;
        }
        const variables = {};
        for (const pair of pairs) {
            const idx = pair.indexOf("=");
            if (idx === -1) {
                variables[pair] = null;
            }
            else {
                variables[pair.slice(0, idx)] = pair.slice(idx + 1);
            }
        }
        const res = await apiRequest(`/v1/projects/${encodeURIComponent(slug)}/env`, {
            method: "PUT",
            body: JSON.stringify({ variables }),
        });
        console.log(JSON.stringify(res.data, null, 2));
        if (!res.ok)
            process.exit(1);
        return;
    }
    if (cmd === "usage") {
        const res = await apiRequest("/v1/usage");
        console.log(JSON.stringify(res.data, null, 2));
        if (!res.ok)
            process.exit(1);
        return;
    }
    throw new Error(`Unknown command: ${cmd}. Run \`kites help\`.`);
}
main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
});
