import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const CONFIG_DIR = path.join(os.homedir(), ".kites");
const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");
export function loadConfig() {
    const defaultUrl = process.env.KITES_API_URL || "https://api.kites.cloud";
    const envToken = process.env.KITES_TOKEN;
    if (!fs.existsSync(CONFIG_FILE)) {
        return { apiUrl: defaultUrl, token: envToken };
    }
    try {
        const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
        return {
            apiUrl: process.env.KITES_API_URL || parsed.apiUrl || defaultUrl,
            token: envToken || parsed.token,
            email: parsed.email,
        };
    }
    catch {
        return { apiUrl: defaultUrl, token: envToken };
    }
}
export function saveConfig(config) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), { mode: 0o600 });
}
