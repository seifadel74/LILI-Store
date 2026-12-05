// Postinstall patch: @electron/packager's bundled extract-zip@2 stalls mid-way
// through large archives on some Windows/Node combinations (observed on Node 24),
// causing `electron-forge package`/`make` to exit silently at "Finalizing package".
// This replaces the extractor with the OS bsdtar (C:\Windows\System32\tar.exe),
// which handles zip files reliably. Idempotent — safe to run on every install.
const fs = require('fs')
const path = require('path')

const target = path.join(__dirname, '..', 'node_modules', '@electron', 'packager', 'dist', 'unzip.js')
if (!fs.existsSync(target)) {
  console.log('[patch] @electron/packager not installed, skipping')
  process.exit(0)
}

const patched = `"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractElectronZip = void 0;
const child_process_1 = require("child_process");
const util_1 = require("util");
const fs_extra_1 = __importDefault(require("fs-extra"));
const execFileAsync = (0, util_1.promisify)(child_process_1.execFile);
async function extractElectronZip(zipPath, targetDir) {
    await fs_extra_1.default.mkdirp(targetDir);
    await execFileAsync('C:/Windows/System32/tar.exe', ['-xf', zipPath, '-C', targetDir]);
}
exports.extractElectronZip = extractElectronZip;
`

const current = fs.readFileSync(target, 'utf8')
if (current.includes('System32/tar.exe')) {
  console.log('[patch] packager unzip already patched')
} else {
  fs.writeFileSync(target, patched)
  console.log('[patch] @electron/packager unzip.js patched to use system bsdtar')
}
