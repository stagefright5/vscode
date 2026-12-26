#!/usr/bin/env node
/**
 * Migrates keybindings.json and settings.json from VSCodium (or a backup dir)
 * into ~/Library/Application Support/Code - OSS/User/, layers performance +
 * experimental + privacy/de-AI settings, and configures ~/.code-local/argv.json.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const home = os.homedir();
const customDir = import.meta.dirname;
const sourceUserDir = process.argv[2] ?? path.join(home, 'Library', 'Application Support', 'VSCodium', 'User');
const targetUserDir = path.join(home, 'Library', 'Application Support', 'Code - OSS', 'User');
const dataFolderDir = path.join(home, '.code-local');

fs.mkdirSync(targetUserDir, { recursive: true });
fs.mkdirSync(dataFolderDir, { recursive: true });

// 1. Copy keybindings.json verbatim
const srcKeybindings = path.join(sourceUserDir, 'keybindings.json');
const dstKeybindings = path.join(targetUserDir, 'keybindings.json');
if (fs.existsSync(srcKeybindings)) {
	fs.copyFileSync(srcKeybindings, dstKeybindings);
	console.log(`[ok] Copied keybindings.json -> ${dstKeybindings}`);
} else {
	console.log(`[warn] No source keybindings.json at ${srcKeybindings}`);
}

// 2. Merge existing settings.json with perf-and-privacy-settings.json
const srcSettingsPath = path.join(sourceUserDir, 'settings.json');
const dstSettingsPath = path.join(targetUserDir, 'settings.json');
const overlayPath = path.join(customDir, 'perf-and-privacy-settings.json');

let baseSettings: Record<string, unknown> = {};
if (fs.existsSync(srcSettingsPath)) {
	baseSettings = JSON.parse(fs.readFileSync(srcSettingsPath, 'utf8'));
	console.log(`[ok] Loaded base settings from ${srcSettingsPath} (${Object.keys(baseSettings).length} keys)`);
} else if (fs.existsSync(dstSettingsPath)) {
	baseSettings = JSON.parse(fs.readFileSync(dstSettingsPath, 'utf8'));
	console.log(`[ok] Loaded existing target settings from ${dstSettingsPath}`);
}

const overlaySettings = JSON.parse(fs.readFileSync(overlayPath, 'utf8')) as Record<string, unknown>;

const mergedSettings: Record<string, unknown> = {
	...baseSettings,
	...overlaySettings,
};

// Deep-merge object maps so user exclusions aren't clobbered
for (const mapKey of ['files.watcherExclude', 'search.exclude']) {
	if (typeof baseSettings[mapKey] === 'object' && baseSettings[mapKey] !== null) {
		mergedSettings[mapKey] = {
			...(baseSettings[mapKey] as Record<string, unknown>),
			...(overlaySettings[mapKey] as Record<string, unknown>),
		};
	}
}

fs.writeFileSync(dstSettingsPath, JSON.stringify(mergedSettings, null, 2) + '\n', 'utf8');
console.log(`[ok] Wrote merged settings.json -> ${dstSettingsPath} (${Object.keys(mergedSettings).length} keys)`);

// 3. Configure ~/.code-local/argv.json (crash reporter off, GPU acceleration enabled)
const argvPath = path.join(dataFolderDir, 'argv.json');
const argvConfig = {
	'enable-crash-reporter': false,
	'disable-hardware-acceleration': false,
	'password-store': 'keychain',
};
fs.writeFileSync(argvPath, JSON.stringify(argvConfig, null, '\t') + '\n', 'utf8');
console.log(`[ok] Wrote argv.json -> ${argvPath}`);
