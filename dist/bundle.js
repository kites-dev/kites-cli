import fs from "node:fs";
import path from "node:path";
const DEFAULT_IGNORED_DIRS = new Set([
    "node_modules",
    ".git",
    ".wrangler",
    ".next",
    ".turbo",
    ".venv",
    "__pycache__",
    "vendor",
]);
const TEXT_EXTENSIONS = new Set([
    ".html",
    ".htm",
    ".css",
    ".scss",
    ".js",
    ".mjs",
    ".cjs",
    ".ts",
    ".tsx",
    ".jsx",
    ".json",
    ".svg",
    ".txt",
    ".md",
    ".xml",
    ".yml",
    ".yaml",
    ".env",
    ".toml",
    ".py",
    ".go",
    ".rs",
    ".php",
    ".sql",
    ".sh",
    ".conf",
    ".ini",
    ".dockerfile",
    ".prisma",
]);
const TEXT_BASENAMES = new Set([
    "dockerfile",
    "makefile",
    "procfile",
    ".dockerignore",
    ".gitignore",
    ".htaccess",
    "caddyfile",
]);
export function collectDirectoryFiles(rootDir, maxBytes = 20 * 1024 * 1024) {
    const absRoot = path.resolve(rootDir);
    if (!fs.existsSync(absRoot)) {
        throw new Error(`Directory not found: ${absRoot}`);
    }
    const files = [];
    let totalBytes = 0;
    function walk(dir) {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
            if (entry.isDirectory()) {
                if (DEFAULT_IGNORED_DIRS.has(entry.name))
                    continue;
                walk(path.join(dir, entry.name));
            }
            else if (entry.isFile()) {
                if (entry.name === ".DS_Store")
                    continue;
                const fullPath = path.join(dir, entry.name);
                const relPath = path.relative(absRoot, fullPath).split(path.sep).join("/");
                const buf = fs.readFileSync(fullPath);
                totalBytes += buf.byteLength;
                if (totalBytes > maxBytes) {
                    throw new Error(`Bundle exceeds CLI limit of ${Math.round(maxBytes / 1024 / 1024)} MB`);
                }
                const ext = path.extname(entry.name).toLowerCase();
                const lowerName = entry.name.toLowerCase();
                const isText = TEXT_EXTENSIONS.has(ext) || TEXT_BASENAMES.has(lowerName) || lowerName.startsWith(".env");
                files.push({
                    path: relPath,
                    content: isText ? buf.toString("utf8") : buf.toString("base64"),
                    encoding: isText ? "utf8" : "base64",
                });
            }
        }
    }
    walk(absRoot);
    return files;
}
