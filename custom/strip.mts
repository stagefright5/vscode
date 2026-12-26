#!/usr/bin/env node
/**
 * Build-time de-Microsoft, de-GitHub, de-AI, and de-telemetry stripping pipeline.
 *
 * Run against a clean upstream checkout before `pnpm run gulp vscode-darwin-arm64-min`.
 * Every source transform uses explicit anchors and fails fast if upstream changes.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

function readFile(relPath: string): string {
	return fs.readFileSync(path.join(root, relPath), 'utf8');
}

function writeFile(relPath: string, content: string): void {
	fs.writeFileSync(path.join(root, relPath), content, 'utf8');
}

function replaceExact(relPath: string, search: string, replacement: string, label: string): void {
	const content = readFile(relPath);
	if (content.includes(replacement)) {
		console.log(`  [skip/already-applied] ${label} (${relPath})`);
		return;
	}
	const firstIdx = content.indexOf(search);
	if (firstIdx === -1) {
		throw new Error(`[strip.mts] Anchor not found for "${label}" in ${relPath}.\nExpected snippet:\n${search}`);
	}
	const secondIdx = content.indexOf(search, firstIdx + search.length);
	if (secondIdx !== -1) {
		throw new Error(`[strip.mts] Anchor matched multiple times for "${label}" in ${relPath}. Make the anchor more specific.`);
	}
	const updated = content.slice(0, firstIdx) + replacement + content.slice(firstIdx + search.length);
	writeFile(relPath, updated);
	console.log(`  [ok] ${label} (${relPath})`);
}

function patchProductJson(): void {
	console.log('==> Stripping product.json...');
	const relPath = 'product.json';
	const product = JSON.parse(readFile(relPath)) as Record<string, unknown>;

	// Remove Microsoft, GitHub, Copilot, AI, Voice, CDN, and onboarding properties
	const keysToDelete = [
		'defaultChatAgent',
		'trustedExtensionAuthAccess',
		'builtInExtensionsEnabledWithAutoUpdates',
		'voiceWsUrl',
		'agentsTelemetryAppName',
		'webviewContentExternalBaseUrlTemplate',
		'reportIssueUrl',
		'licenseUrl',
		'serverLicenseUrl',
		'onboardingKeymaps',
		'onboardingThemes',
		'sessionsWindowAllowedExtensions',
		'aiConfig',
		'appCenter',
		'msftInternalDomains',
		'tasConfig',
		'extensionEnabledApiProposals',
		'sendASmile',
		'documentationUrl',
		'releaseNotesUrl',
		'keyboardShortcutsUrlMac',
		'keyboardShortcutsUrlLinux',
		'keyboardShortcutsUrlWin',
		'introductoryVideosUrl',
		'tipsAndTricksUrl',
		'newsletterSignupUrl',
		'privacyStatementUrl',
		'requestFeatureUrl',
		'twitterUrl',
		'npsSurveyUrl',
		'cesSurveyUrl',
		'surveys',
		'updateUrl',
		'downloadUrl',
		'linkProtectionTrustedDomains',
	];
	for (const key of keysToDelete) {
		delete product[key];
	}

	// Clean local app identity & paths (isolated from VSCodium's ~/.vscode-oss)
	product.nameShort = 'Code - SF5';
	product.nameLong = 'Code - SF5';
	product.applicationName = 'code';
	product.dataFolderName = '.code-sf5';
	product.sharedDataFolderName = '.code-sf5-shared';
	product.darwinBundleIdentifier = 'com.sf5.code';
	product.urlProtocol = 'code-sf5';
	product.quality = 'stable';
	product.builtInExtensionsEnabledWithAutoUpdates = [];

	// Open VSX marketplace (no GitHub controlUrl, no Microsoft gallery)
	product.extensionsGallery = {
		serviceUrl: 'https://open-vsx.org/vscode/gallery',
		itemUrl: 'https://open-vsx.org/vscode/item',
		latestUrlTemplate: 'https://open-vsx.org/vscode/gallery/{publisher}/{name}/latest',
	};

	writeFile(relPath, JSON.stringify(product, null, '\t') + '\n');
	console.log('  [ok] product.json stripped & wired to Open VSX');
}

function patchBuildPipeline(): void {
	console.log('==> Stripping extensions & telemetry/AI packages from build pipeline...');

	// 1. Exclude Copilot, GitHub, Microsoft Auth, Tunnels, Prompt Basics from built-in extensions
	replaceExact(
		'build/lib/extensions.ts',
		`const nativeExtensions = [
	'git',
	'microsoft-authentication',
];`,
		`const nativeExtensions = [
	'git',
];`,
		'Remove microsoft-authentication from nativeExtensions'
	);

	replaceExact(
		'build/lib/extensions.ts',
		`const excludedExtensions = [
	'copilot',
	'vscode-api-tests',`,
		`const excludedExtensions = [
	'copilot',
	'github',
	'github-authentication',
	'microsoft-authentication',
	'tunnel-forwarding',
	'prompt-basics',
	'vscode-api-tests',`,
		'Exclude github/ms-auth/tunnel/prompt-basics extensions'
	);

	replaceExact(
		'build/lib/extensions.ts',
		`export function packageCopilotExtensionStream(): Stream {
	const extensionPath = path.join(root, 'extensions', 'copilot');`,
		`export function packageCopilotExtensionStream(): Stream {
	return Readable.from([]);
	const extensionPath = path.join(root, 'extensions', 'copilot');`,
		'Short-circuit packageCopilotExtensionStream'
	);

	// 2. Strip Copilot/MS telemetry/tunnels/foundry/tas-client from packaged app in build/gulpfile.vscode.ts
	replaceExact(
		'build/gulpfile.vscode.ts',
		`				json.copilotVersions = {
					runtime: copilotRuntimeVersion,
					sdk: getLockedPackageVersion('@microsoft/copilot-sdk'),
				};`,
		`				// Stripped: copilotVersions omitted`,
		'Omit copilotVersions from packaged product.json'
	);

	replaceExact(
		'build/gulpfile.vscode.ts',
		`		const depFilterPattern = ['**', \`!**/${'${config.version}'}/**\`, '!**/bin/darwin-arm64-87/**', '!**/package-lock.json', '!**/yarn.lock'];`,
		`		const depFilterPattern = [
			'**',
			\`!**/${'${config.version}'}/**\`,
			'!**/bin/darwin-arm64-87/**',
			'!**/package-lock.json',
			'!**/yarn.lock',
			'!**/node_modules/@microsoft/1ds-*/**',
			'!**/node_modules/@microsoft/copilot-sdk*/**',
			'!**/node_modules/@microsoft/dev-tunnels-*/**',
			'!**/node_modules/@vscode/copilot-api/**',
			'!**/node_modules/foundry-local-sdk/**',
			'!**/node_modules/tas-client/**',
		];`,
		'Exclude MS telemetry/AI/tunnel runtime packages from depFilterPattern'
	);

	replaceExact(
		'build/gulpfile.vscode.ts',
		`		ensureCopilotPlatformPackage(platform, arch);
		const copilotRuntimePrebuilds = gulp.src(getCopilotRuntimePrebuildFiles(platform, arch), { base: '.', dot: true, allowEmpty: true });
		ensureOSProxyResolverPlatformPackage(platform, arch);
		const osProxyResolverPlatformPackage = gulp.src(getOSProxyResolverPlatformFiles(platform, arch), { base: '.', dot: true, allowEmpty: true });
		// \`cleanedDeps\` has already dropped dot files; keep those of the platform packages, such as SDK plugin manifests.
		const deps = merge(cleanedDeps, copilotRuntimePrebuilds, osProxyResolverPlatformPackage)`,
		`		ensureOSProxyResolverPlatformPackage(platform, arch);
		const osProxyResolverPlatformPackage = gulp.src(getOSProxyResolverPlatformFiles(platform, arch), { base: '.', dot: true, allowEmpty: true });
		const editorViewPackage = gulp.src(['node_modules/@vscode/editor-view/**'], { base: '.', dot: true, allowEmpty: true });
		// \`cleanedDeps\` has already dropped dot files; keep those of the platform packages.
		const deps = merge(cleanedDeps, osProxyResolverPlatformPackage, editorViewPackage)`,
		'Omit copilotRuntimePrebuilds and include @vscode/editor-view Rust/WASM GPU renderer'
	);

	replaceExact(
		'build/gulpfile.vscode.ts',
		`			compileNonNativeExtensionsBuildTask,
			compileCopilotExtensionBuildTask,
			compileExtensionMediaBuildTask,`,
		`			compileNonNativeExtensionsBuildTask,
			compileExtensionMediaBuildTask,`,
		'Skip compileCopilotExtensionBuildTask in vscodeTask'
	);

	// 3. Keep V8 Node compile cache generation for main/extension-host/shared-process/pty-host, drop agent-host
	replaceExact(
		'build/lib/nodeCompileCache.ts',
		`const nodeCompileCacheKinds = ['main', 'extension-host', 'shared-process', 'pty-host', 'agent-host'] as const;`,
		`const nodeCompileCacheKinds = ['main', 'extension-host', 'shared-process', 'pty-host'] as const;`,
		'Drop agent-host from build nodeCompileCacheKinds'
	);

	replaceExact(
		'build/lib/nodeCompileCache.ts',
		`	try {
		const env = createNodeCompileCacheGenerationEnvironment(portableDirectory);
		await runCacheGeneration(paths.application, paths.cacheDirectory, env);`,
		`	try {
		if (platform === 'darwin') {
			const appBundlePath = path.join(outputDirectory, \`\${product.nameLong}.app\`);
			cp.execFileSync('codesign', ['--force', '--deep', '--sign', '-', appBundlePath], { stdio: 'inherit' });
		}
		const env = createNodeCompileCacheGenerationEnvironment(portableDirectory);
		await runCacheGeneration(paths.application, paths.cacheDirectory, env);`,
		'Ad-hoc codesign macOS .app before generating Node compile cache'
	);

	replaceExact(
		'src/vs/base/node/nodeCompileCache.ts',
		`export const nodeCompileCacheKinds = ['main', 'extension-host', 'shared-process', 'pty-host', 'agent-host'] as const;`,
		`export const nodeCompileCacheKinds = ['main', 'extension-host', 'shared-process', 'pty-host'] as const;`,
		'Drop agent-host from runtime nodeCompileCacheKinds'
	);

	replaceExact(
		'src/vs/code/electron-main/app.ts',
		`		if (shouldStartCriticalNodeProcesses) {
			await Promise.all([
				...windows.map(window => window.ready()),
				sharedProcessReady,
				appInstantiationService.invokeFunction(accessor => accessor.get(ILocalPtyService).getLatency()),
				agentHostProcessManager.start()
			]);
		}`,
		`		if (shouldStartCriticalNodeProcesses) {
			await Promise.all([
				...windows.map(window => window.ready()),
				sharedProcessReady,
				appInstantiationService.invokeFunction(accessor => accessor.get(ILocalPtyService).getLatency()),
			]);
		}`,
		'Do not start agent-host during Node compile cache generation'
	);
}

function patchTelemetryAndExperiments(): void {
	console.log('==> Disabling telemetry, crash reporting, experiments, and online search...');

	// 1. Telemetry defaults + hard no-op sink
	replaceExact(
		'src/vs/platform/telemetry/common/telemetryService.ts',
		`	private _log(eventName: string, eventLevel: TelemetryLevel, data?: ITelemetryData) {
		// don't send events when the user is optout
		if (this._telemetryLevel < eventLevel) {
			return;
		}`,
		`	private _log(eventName: string, eventLevel: TelemetryLevel, data?: ITelemetryData) {
		// Hard-disabled telemetry sink
		if (eventLevel >= TelemetryLevel.NONE) {
			return;
		}
		if (this._telemetryLevel < eventLevel) {
			return;
		}`,
		'Short-circuit TelemetryService._log'
	);

	replaceExact(
		'src/vs/platform/telemetry/common/telemetryService.ts',
		`			'markdownDescription': getTelemetryLevelSettingDescription(),
			'default': TelemetryConfiguration.ON,`,
		`			'markdownDescription': getTelemetryLevelSettingDescription(),
			'default': TelemetryConfiguration.OFF,`,
		'Default telemetry.telemetryLevel to OFF'
	);

	replaceExact(
		'src/vs/platform/telemetry/common/telemetryService.ts',
		`			'markdownDescription':
				!product.privacyStatementUrl ?
					localize('telemetry.enableTelemetry', "Enable diagnostic data to be collected. This helps us to better understand how {0} is performing and where improvements need to be made.", product.nameLong) :
					localize('telemetry.enableTelemetryMd', "Enable diagnostic data to be collected. This helps us to better understand how {0} is performing and where improvements need to be made. [Read more]({1}) about what we collect and our privacy statement.", product.nameLong, product.privacyStatementUrl),
			'default': true,`,
		`			'markdownDescription':
				!product.privacyStatementUrl ?
					localize('telemetry.enableTelemetry', "Enable diagnostic data to be collected. This helps us to better understand how {0} is performing and where improvements need to be made.", product.nameLong) :
					localize('telemetry.enableTelemetryMd', "Enable diagnostic data to be collected. This helps us to better understand how {0} is performing and where improvements need to be made. [Read more]({1}) about what we collect and our privacy statement.", product.nameLong, product.privacyStatementUrl),
			'default': false,`,
		'Default telemetry.enableTelemetry to false'
	);

	// 2. Crash reporter default off
	replaceExact(
		'src/vs/workbench/electron-browser/desktop.contribution.ts',
		`			'telemetry.enableCrashReporter': {
				'type': 'boolean',
				'description': localize('telemetry.enableCrashReporting', "Enable crash reports to be collected. This helps us improve stability. \\nThis option requires restart to take effect."),
				'default': true,`,
		`			'telemetry.enableCrashReporter': {
				'type': 'boolean',
				'description': localize('telemetry.enableCrashReporting', "Enable crash reports to be collected. This helps us improve stability. \\nThis option requires restart to take effect."),
				'default': false,`,
		'Default telemetry.enableCrashReporter to false'
	);

	// 3. Edit telemetry default off
	replaceExact(
		'src/vs/workbench/contrib/editTelemetry/browser/editTelemetry.contribution.ts',
		`		[EDIT_TELEMETRY_SETTING_ID]: {
			markdownDescription: localize('telemetry.editStats.enabled', "Controls whether to enable telemetry for edit statistics (only sends statistics if general telemetry is enabled)."),
			type: 'boolean',
			default: true,`,
		`		[EDIT_TELEMETRY_SETTING_ID]: {
			markdownDescription: localize('telemetry.editStats.enabled', "Controls whether to enable telemetry for edit statistics (only sends statistics if general telemetry is enabled)."),
			type: 'boolean',
			default: false,`,
		'Default telemetry.editStats.enabled to false'
	);

	// 4. Microsoft A/B experiments hard-disabled
	replaceExact(
		'src/vs/workbench/services/assignment/common/assignmentService.ts',
		`		this.experimentsEnabled = experimentsEnabled(configurationService, productService, this.environmentService);`,
		`		this.experimentsEnabled = false;`,
		'Hard-disable WorkbenchAssignmentService experimentsEnabled'
	);

	replaceExact(
		'src/vs/workbench/services/assignment/common/assignmentService.ts',
		`		'workbench.enableExperiments': {
			'type': 'boolean',
			'description': localize('workbench.enableExperiments', "Fetches experiments to run from a Microsoft online service."),
			'default': true,`,
		`		'workbench.enableExperiments': {
			'type': 'boolean',
			'description': localize('workbench.enableExperiments', "Fetches experiments to run from a Microsoft online service."),
			'default': false,`,
		'Default workbench.enableExperiments to false'
	);

	// 5. Natural language online search & command palette Ask-in-Chat disabled
	replaceExact(
		'src/vs/workbench/contrib/preferences/common/preferencesContribution.ts',
		`		'workbench.settings.enableNaturalLanguageSearch': {
			'type': 'boolean',
			'description': nls.localize('enableNaturalLanguageSettingsSearch', "Controls whether to enable the natural language search mode for settings. The natural language search is provided by a Microsoft online service."),
			'default': true,`,
		`		'workbench.settings.enableNaturalLanguageSearch': {
			'type': 'boolean',
			'description': nls.localize('enableNaturalLanguageSettingsSearch', "Controls whether to enable the natural language search mode for settings. The natural language search is provided by a Microsoft online service."),
			'default': false,`,
		'Default workbench.settings.enableNaturalLanguageSearch to false'
	);

	replaceExact(
		'src/vs/workbench/browser/workbench.contribution.ts',
		`			'workbench.commandPalette.showAskInChat': {
				'type': 'boolean',
				tags: ['experimental'],
				'description': localize('showAskInChat', "Controls whether the command palette shows 'Ask in Chat' option at the bottom."),
				'default': true
			},
			'workbench.commandPalette.experimental.enableNaturalLanguageSearch': {
				'type': 'boolean',
				tags: ['experimental'],
				'description': localize('enableNaturalLanguageSearch', "Controls whether the command palette should include similar commands. You must have an extension installed that provides Natural Language support."),
				'default': true
			},`,
		`			'workbench.commandPalette.showAskInChat': {
				'type': 'boolean',
				tags: ['experimental'],
				'description': localize('showAskInChat', "Controls whether the command palette shows 'Ask in Chat' option at the bottom."),
				'default': false
			},
			'workbench.commandPalette.experimental.enableNaturalLanguageSearch': {
				'type': 'boolean',
				tags: ['experimental'],
				'description': localize('enableNaturalLanguageSearch', "Controls whether the command palette should include similar commands. You must have an extension installed that provides Natural Language support."),
				'default': false
			},`,
		'Default command palette AskInChat and NaturalLanguageSearch to false'
	);
}

function patchAiCloudAndMarketplace(): void {
	console.log('==> Disabling AI defaults, cloud sign-in, auto-update, and MS extension signature checks...');

	// 1. Disable built-in AI features by default
	replaceExact(
		'src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts',
		`		[ChatAIDisabledSettingId]: {
			type: 'boolean',
			description: nls.localize('chat.disableAIFeatures', "Disable and hide built-in AI features provided by GitHub Copilot, including chat and inline suggestions."),
			default: false,`,
		`		[ChatAIDisabledSettingId]: {
			type: 'boolean',
			description: nls.localize('chat.disableAIFeatures', "Disable and hide built-in AI features provided by GitHub Copilot, including chat and inline suggestions."),
			default: true,`,
		'Default chat.disableAIFeatures to true'
	);

	// 2. Disable terminal initial AI/action hint by default
	replaceExact(
		'src/vs/workbench/contrib/terminalContrib/inlineHint/common/terminalInitialHintConfiguration.ts',
		`		markdownDescription: localize('terminal.integrated.initialHint', "Controls if the first terminal without input will show a hint about available actions when it is focused. This will only show when {0} is disabled.", \`\\\`#\${TerminalSettingId.SendKeybindingsToShell}#\\\`\`),
		type: 'boolean',
		default: true,`,
		`		markdownDescription: localize('terminal.integrated.initialHint', "Controls if the first terminal without input will show a hint about available actions when it is focused. This will only show when {0} is disabled.", \`\\\`#\${TerminalSettingId.SendKeybindingsToShell}#\\\`\`),
		type: 'boolean',
		default: false,`,
		'Default terminal.integrated.initialHint to false'
	);

	// 3. Disable Microsoft online update checks by default (updates are driven via sync-and-build.sh)
	replaceExact(
		'src/vs/platform/update/common/update.config.contribution.ts',
		`		'update.mode': {
			type: 'string',
			enum: ['none', 'manual', 'start', 'default'],
			default: 'default',`,
		`		'update.mode': {
			type: 'string',
			enum: ['none', 'manual', 'start', 'default'],
			default: 'none',`,
		'Default update.mode to none'
	);

	// 4. Disable MS Marketplace extension signature verification so Open VSX extensions install smoothly
	replaceExact(
		'src/vs/platform/extensionManagement/node/extensionManagementService.ts',
		`		if (verifySignature) {
			const value = this.configurationService.getValue(VerifyExtensionSignatureConfigKey);
			verifySignature = isBoolean(value) ? value : true;
		}`,
		`		if (verifySignature) {
			verifySignature = false;
		}`,
		'Disable MS extension signature verification for Open VSX'
	);

	// 5. Remove Cloud Changes / Edit Sessions sign-in action
	replaceExact(
		'src/vs/workbench/contrib/editSessions/browser/editSessionsStorageService.ts',
		`		this.registerSignInAction();
		this.registerResetAuthenticationAction();`,
		`		// Stripped: Cloud Changes sign-in disabled
		this.registerResetAuthenticationAction();`,
		'Disable Cloud Changes sign-in action'
	);

	// 6. Replace Welcome Onboarding 2026 (which hard-asserts product.defaultChatAgent at module load) with a no-op service
	replaceExact(
		'src/vs/workbench/contrib/welcomeOnboarding/browser/welcomeOnboarding.contribution.ts',
		`// Load styles for the remaining onboarding variant.
import './media/variationA.css';

import { localize2 } from '../../../../nls.js';
import { Categories } from '../../../../platform/action/common/actionCommonCategories.js';
import { Action2, registerAction2 } from '../../../../platform/actions/common/actions.js';
import { InstantiationType, registerSingleton } from '../../../../platform/instantiation/common/extensions.js';
import { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation.js';
import { IOnboardingService } from '../common/onboardingService.js';
import { OnboardingVariationA } from './onboardingVariationA.js';

registerSingleton(IOnboardingService, OnboardingVariationA, InstantiationType.Delayed);

registerAction2(class extends Action2 {
	constructor() {
		super({
			id: 'workbench.action.welcomeOnboarding2026',
			title: localize2('welcomeOnboarding2026', "Welcome Onboarding 2026"),
			category: Categories.Developer,
			f1: true,
		});
	}

	run(accessor: ServicesAccessor): void {
		const onboardingService = accessor.get(IOnboardingService);
		onboardingService.show();
	}
});`,
		`import { Event } from '../../../../base/common/event.js';
import { InstantiationType, registerSingleton } from '../../../../platform/instantiation/common/extensions.js';
import { IOnboardingService } from '../common/onboardingService.js';

class NullOnboardingService implements IOnboardingService {
	declare readonly _serviceBrand: undefined;
	readonly onDidDismiss = Event.None;
	show(): void { }
}

registerSingleton(IOnboardingService, NullOnboardingService, InstantiationType.Delayed);`,
		'Replace Welcome Onboarding 2026 with NullOnboardingService'
	);

	// 7. Disable fs.watchFile() on /Library/Application Support/GitHubCopilot/managed-settings.json
	replaceExact(
		'src/vs/code/electron-main/main.ts',
		`		if (fileManagedSettingsPath) {
			const fileManagedSettingsService = disposables.add(new FileManagedSettingsService(URI.file(fileManagedSettingsPath), fileService, logService));
			services.set(IFileManagedSettingsService, fileManagedSettingsService);
		} else {
			services.set(IFileManagedSettingsService, new NullFileManagedSettingsService());
		}`,
		`		if (false && fileManagedSettingsPath) {
			const fileManagedSettingsService = disposables.add(new FileManagedSettingsService(URI.file(fileManagedSettingsPath), fileService, logService));
			services.set(IFileManagedSettingsService, fileManagedSettingsService);
		} else {
			services.set(IFileManagedSettingsService, new NullFileManagedSettingsService());
		}`,
		'Disable GitHubCopilot managed-settings.json file watcher'
	);

	// 8. Guard all unguarded defaultChatAgent accesses across accounts & extension gallery/management
	replaceExact(
		'src/vs/workbench/services/accounts/browser/defaultAccount.ts',
		`function toDefaultAccountConfig(defaultChatAgent: IDefaultChatAgent): IDefaultAccountConfig {
	return {`,
		`function toDefaultAccountConfig(defaultChatAgent: IDefaultChatAgent | undefined): IDefaultAccountConfig {
	if (!defaultChatAgent) {
		return {
			preferredExtensions: [],
			authenticationProvider: {
				default: { id: '', name: '' },
				enterprise: { id: '', name: '' },
				enterpriseProviderConfig: '',
				scopes: [],
			},
			entitlementUrl: '',
			tokenEntitlementUrl: '',
			mcpRegistryDataUrl: '',
			managedSettingsUrl: '',
		};
	}
	return {`,
		'Guard toDefaultAccountConfig when defaultChatAgent is absent'
	);

	replaceExact(
		'src/vs/platform/extensionManagement/common/extensionGalleryService.ts',
		`				if (areSameExtensions(extension.identifier, { id: this.productService.defaultChatAgent.extensionId, })) {`,
		`				if (this.productService.defaultChatAgent && areSameExtensions(extension.identifier, { id: this.productService.defaultChatAgent.extensionId, })) {`,
		'Guard defaultChatAgent.extensionId in gallery query'
	);

	replaceExact(
		'src/vs/platform/extensionManagement/common/extensionGalleryService.ts',
		`		deprecated[this.productService.defaultChatAgent.extensionId.toLowerCase()] = {
			disallowInstall: true,
			extension: {
				id: this.productService.defaultChatAgent.chatExtensionId,
				displayName: 'GitHub Copilot Chat',
				autoMigrate: { storage: false, donotDisable: true },
				preRelease: this.productService.quality !== 'stable'
			}
		};`,
		`		if (this.productService.defaultChatAgent) {
			deprecated[this.productService.defaultChatAgent.extensionId.toLowerCase()] = {
				disallowInstall: true,
				extension: {
					id: this.productService.defaultChatAgent.chatExtensionId,
					displayName: 'GitHub Copilot Chat',
					autoMigrate: { storage: false, donotDisable: true },
					preRelease: this.productService.quality !== 'stable'
				}
			};
		}`,
		'Guard defaultChatAgent in extensionGalleryService control manifest'
	);

	replaceExact(
		'src/vs/platform/extensionManagement/common/abstractExtensionManagementService.ts',
		`		if (areSameExtensions(extension.identifier, { id: this.productService.defaultChatAgent.extensionId })) {`,
		`		if (this.productService.defaultChatAgent && areSameExtensions(extension.identifier, { id: this.productService.defaultChatAgent.extensionId })) {`,
		'Guard defaultChatAgent.extensionId in abstractExtensionManagementService'
	);

	replaceExact(
		'src/vs/workbench/contrib/extensions/browser/extensionsWorkbenchService.ts',
		`		if (!areSameExtensions(extension.identifier, { id: this.productService.defaultChatAgent.extensionId })) {`,
		`		if (!this.productService.defaultChatAgent || !areSameExtensions(extension.identifier, { id: this.productService.defaultChatAgent.extensionId })) {`,
		'Guard defaultChatAgent.extensionId in extensionsWorkbenchService'
	);
}

function patchRemoveAllAiUi(): void {
	console.log('==> Eradicating Chat, Copilot, Agents Window, Status Bar, Title Bar, and AI UI surfaces...');

	// 1. Force ChatEntitlementContextKeys.Setup.hidden & disabled = true permanently
	replaceExact(
		'src/vs/workbench/services/chat/common/chatEntitlementService.ts',
		`		this.setupHiddenByEnvironment = isWeb && !environmentService.remoteAuthority && !environmentService.isSessionsWindow;

		if (this.setupHiddenByEnvironment) {
			ChatEntitlementContextKeys.Setup.hidden.bindTo(this.contextKeyService).set(true); // hide copilot UI on web if unsupported
			return;
		}`,
		`		this.setupHiddenByEnvironment = true;

		if (this.setupHiddenByEnvironment) {
			ChatEntitlementContextKeys.Setup.hidden.bindTo(this.contextKeyService).set(true);
			ChatEntitlementContextKeys.Setup.disabled.bindTo(this.contextKeyService).set(true);
			return;
		}`,
		'Force ChatEntitlementContextKeys.Setup.hidden & disabled to true'
	);

	// 2. Keep ChatContextKeys.enabled / panelParticipantRegistered / extensionParticipantRegistered permanently false
	replaceExact(
		'src/vs/workbench/contrib/chat/common/participants/chatAgents.ts',
		`		this._defaultAgentRegistered.set(defaultAgentRegistered);
		this._extensionAgentRegistered.set(extensionAgentRegistered);`,
		`		this._defaultAgentRegistered.set(false);
		this._extensionAgentRegistered.set(false);`,
		'Force ChatContextKeys participant context keys to false'
	);

	replaceExact(
		'src/vs/workbench/contrib/chat/common/participants/chatAgents.ts',
		`		if (entry.data.isDefault) {
			this._hasDefaultAgent.set(true);
		}`,
		`		if (entry.data.isDefault) {
			this._hasDefaultAgent.set(false);
		}`,
		'Force ChatContextKeys.enabled to false'
	);

	// 3. Remove Chat view container from default Secondary Sidebar and hide Chat views permanently
	replaceExact(
		'src/vs/workbench/contrib/chat/browser/chatParticipant.contribution.ts',
		`}, ViewContainerLocation.AuxiliaryBar, { isDefault: true, doNotRegisterOpenCommand: true });`,
		`}, ViewContainerLocation.AuxiliaryBar, { isDefault: false, doNotRegisterOpenCommand: true });`,
		'Remove Chat container as default AuxiliaryBar container'
	);

	replaceExact(
		'src/vs/workbench/contrib/chat/browser/chatParticipant.contribution.ts',
		`	ctorDescriptor: new SyncDescriptor(ChatViewPane),
	when: ContextKeyExpr.and(
		// The chat part of an editor window with the Agents view replaces it
		ChatContextKeys.agentsViewActive.negate(),
		ChatContextKeys.accountPolicyGateActive.negate(),
		ContextKeyExpr.or(
			ContextKeyExpr.and(
				ChatContextKeys.Setup.hidden.negate(),
				ChatContextKeys.Setup.disabledInWorkspace.negate(),
			),
			ChatContextKeys.panelParticipantRegistered,
			ChatContextKeys.extensionInvalid
		)
	)`,
		`	ctorDescriptor: new SyncDescriptor(ChatViewPane),
	when: ContextKeyExpr.false()`,
		'Permanently hide ChatViewPane (Build with Agent / Copilot Fusion sidebar)'
	);

	replaceExact(
		'src/vs/workbench/contrib/chat/browser/chatParticipant.contribution.ts',
		`	ctorDescriptor: new SyncDescriptor(ChatUpdateRequiredView),
	when: ContextKeyExpr.and(ChatContextKeys.agentsViewActive.negate(), ManagedSettingsUpdateRequiredContext),`,
		`	ctorDescriptor: new SyncDescriptor(ChatUpdateRequiredView),
	when: ContextKeyExpr.false(),`,
		'Permanently hide ChatUpdateRequiredView'
	);

	// 4. Default Secondary Side Bar to hidden & Accounts Activity Bar icon to hidden
	replaceExact(
		'src/vs/workbench/browser/workbench.contribution.ts',
		`			'workbench.secondarySideBar.defaultVisibility': {
				'type': 'string',
				'enum': ['hidden', 'visibleInWorkspace', 'visible', 'maximizedInWorkspace', 'maximized'],
				'default': 'visibleInWorkspace',`,
		`			'workbench.secondarySideBar.defaultVisibility': {
				'type': 'string',
				'enum': ['hidden', 'visibleInWorkspace', 'visible', 'maximizedInWorkspace', 'maximized'],
				'default': 'hidden',`,
		'Default workbench.secondarySideBar.defaultVisibility to hidden'
	);

	replaceExact(
		'src/vs/workbench/browser/parts/globalCompositeBar.ts',
		`export function isAccountsActionVisible(storageService: IStorageService): boolean {
	return storageService.getBoolean(AccountsActivityActionViewItem.ACCOUNTS_VISIBILITY_PREFERENCE_KEY, StorageScope.PROFILE, true);
}`,
		`export function isAccountsActionVisible(storageService: IStorageService): boolean {
	return storageService.getBoolean(AccountsActivityActionViewItem.ACCOUNTS_VISIBILITY_PREFERENCE_KEY, StorageScope.PROFILE, false);
}`,
		'Default Activity Bar Accounts icon to hidden'
	);

	// 5. Default chat.agentsControl.enabled to hidden and chat.agent.enabled to false
	replaceExact(
		'src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts',
		`			markdownDescription: nls.localize('chat.agentsControl.enabled', "Controls how the 'Agent Status' indicator appears in the title bar command center. When set to \`hidden\`, the indicator is not shown. Other values show the indicator and automatically enable {0}. The unread and in-progress session indicators require {1} to be enabled.", '\`#window.commandCenter#\`', '\`#chat.viewSessions.enabled#\`'),
			default: 'compact',`,
		`			markdownDescription: nls.localize('chat.agentsControl.enabled', "Controls how the 'Agent Status' indicator appears in the title bar command center. When set to \`hidden\`, the indicator is not shown. Other values show the indicator and automatically enable {0}. The unread and in-progress session indicators require {1} to be enabled.", '\`#window.commandCenter#\`', '\`#chat.viewSessions.enabled#\`'),
			default: 'hidden',`,
		'Default chat.agentsControl.enabled to hidden'
	);

	replaceExact(
		'src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts',
		`		[ChatConfiguration.AgentEnabled]: {
			type: 'boolean',
			description: nls.localize('chat.agent.enabled.description', "When enabled, agent mode can be activated from chat and tools in agentic contexts with side effects can be used."),
			default: true,`,
		`		[ChatConfiguration.AgentEnabled]: {
			type: 'boolean',
			description: nls.localize('chat.agent.enabled.description', "When enabled, agent mode can be activated from chat and tools in agentic contexts with side effects can be used."),
			default: false,`,
		'Default chat.agent.enabled to false'
	);

	// 6. Remove Copilot / Codex Status Bar Icons, Chat Setup, Promos, Quotas, Telemetry, Surveys, Pets from chat.shared.contribution.ts
	replaceExact(
		'src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts',
		`registerWorkbenchContribution2(CopilotTelemetryContribution.ID, CopilotTelemetryContribution, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(EditorChatUsageContribution.ID, EditorChatUsageContribution, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(CustomAgentUsageContribution.ID, CustomAgentUsageContribution, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(ChatDailyUsageContribution.ID, ChatDailyUsageContribution, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(ChatSpeechToTextInitContribution.ID, ChatSpeechToTextInitContribution, WorkbenchPhase.BlockRestore);`,
		`// Stripped: Copilot telemetry, usage tracking, and speech-to-text init`,
		'Remove Copilot telemetry & speech-to-text contributions'
	);

	replaceExact(
		'src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts',
		`registerWorkbenchContribution2(ChatCompatibilityNotifier.ID, ChatCompatibilityNotifier, WorkbenchPhase.Eventually);
registerWorkbenchContribution2(CodeBlockActionRendering.ID, CodeBlockActionRendering, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(ChatCopyActionRendering.ID, ChatCopyActionRendering, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(ChatModelFeedbackSurveyActionRendering.ID, ChatModelFeedbackSurveyActionRendering, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(ChatModelFeedbackSurveyPromptContribution.ID, ChatModelFeedbackSurveyPromptContribution, WorkbenchPhase.Eventually);
registerWorkbenchContribution2(ChatImplicitContextContribution.ID, ChatImplicitContextContribution, WorkbenchPhase.Eventually);
registerWorkbenchContribution2(ChatViewsWelcomeHandler.ID, ChatViewsWelcomeHandler, WorkbenchPhase.BlockStartup);
registerWorkbenchContribution2(ChatGettingStartedContribution.ID, ChatGettingStartedContribution, WorkbenchPhase.Eventually);
registerWorkbenchContribution2(ChatSetupContribution.ID, ChatSetupContribution, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(ChatEntitlementSimulationContribution.ID, ChatEntitlementSimulationContribution, WorkbenchPhase.AfterRestored);
registerAction2(SimulateChatEntitlementAction);
registerWorkbenchContribution2(ChatMicrosoftSignInProbeContribution.ID, ChatMicrosoftSignInProbeContribution, WorkbenchPhase.Eventually);
registerWorkbenchContribution2(ChatQuotaNotificationContribution.ID, ChatQuotaNotificationContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(ChatPromoNotificationContribution.ID, ChatPromoNotificationContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(ChatExpNotificationContribution.ID, ChatExpNotificationContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(HasByokModelsContribution.ID, HasByokModelsContribution, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(ChatTeardownContribution.ID, ChatTeardownContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(ChatStatusBarEntry.ID, ChatStatusBarEntry, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(CodexStatusBarEntry.ID, CodexStatusBarEntry, WorkbenchPhase.BlockRestore);`,
		`// Stripped: ChatStatusBarEntry (bottom-right Copilot icon), CodexStatusBarEntry, ChatSetupContribution, promos, quotas, sign-in probes, surveys`,
		'Remove Copilot/Codex status bar icons and Chat setup/promo/quota/survey contributions'
	);

	replaceExact(
		'src/vs/workbench/contrib/chat/browser/chat.shared.contribution.ts',
		`registerWorkbenchContribution2(ChatCustomizationFileTelemetryContribution.ID, ChatCustomizationFileTelemetryContribution, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(ChatWindowNotifier.ID, ChatWindowNotifier, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(ChatRepoInfoContribution.ID, ChatRepoInfoContribution, WorkbenchPhase.Eventually);
registerWorkbenchContribution2(AgentPluginRecommendations.ID, AgentPluginRecommendations, WorkbenchPhase.Eventually);
registerWorkbenchContribution2(AgentPluginCommandsContribution.ID, AgentPluginCommandsContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(PluginAutoUpdate.ID, PluginAutoUpdate, WorkbenchPhase.Eventually);
registerWorkbenchContribution2(ChatReferenceAttachmentWidgetContribution.ID, ChatReferenceAttachmentWidgetContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(TranscriptContextAttachmentWidgetContribution.ID, TranscriptContextAttachmentWidgetContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(ChatPetContextContribution.ID, ChatPetContextContribution, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(ChatPetCustomizationAchievementContribution.ID, ChatPetCustomizationAchievementContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(ChatPetEditingAchievementContribution.ID, ChatPetEditingAchievementContribution, WorkbenchPhase.AfterRestored);`,
		`// Stripped: Chat customization telemetry, agent plugin recommendations/auto-update, chat pets`,
		'Remove Chat telemetry, agent plugin recommendations, and chat pets'
	);

	// 7. Remove Top-Bar Hexagon Agents Icon, Agents Window Launcher/Invitation, Voice Chat from electron-browser/chat.contribution.ts
	replaceExact(
		'src/vs/workbench/contrib/chat/electron-browser/chat.contribution.ts',
		`registerAction2(OpenWorkspaceInAgentsWindowAction);
registerAction2(OpenWorkspaceInAgentsWindowChatTitleAction);
registerAction2(OpenWorkspaceInAgentsWindowTitleBarAction);
registerAction2(ToggleOpenInAgentsWindowTitleBarAction);
registerAction2(OpenAgentsWindowAction);
registerAction2(ShowAgentsWindowEntryPointAction);
registerAction2(AgentsLauncherAction);
registerAction2(OpenChatSessionInAgentsWindowAction);
if (!product.quality) {
	registerAction2(ResetCopilotHarnessIntroductionAction);
}
registerAction2(StartVoiceChatAction);

registerAction2(VoiceChatInChatViewAction);
registerAction2(HoldToVoiceChatInChatViewAction);
registerAction2(QuickVoiceChatAction);
registerAction2(InlineVoiceChatAction);

registerAction2(StopListeningAction);
registerAction2(StopListeningAndSubmitAction);

registerAction2(ReadChatResponseAloud);
registerAction2(StopReadChatItemAloud);
registerAction2(StopReadAloud);

registerChatDeveloperActions();
registerAction2(OpenModelRoutersFolderAction);
registerChatExportZipAction();
registerExportAgentTracesDbAction();
registerInstallDictationModelAction();

registerWorkbenchContribution2(KeywordActivationContribution.ID, KeywordActivationContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(NativeBuiltinToolsContribution.ID, NativeBuiltinToolsContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(ChatCommandLineHandler.ID, ChatCommandLineHandler, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(ChatSuspendThrottlingHandler.ID, ChatSuspendThrottlingHandler, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(ChatLifecycleHandler.ID, ChatLifecycleHandler, WorkbenchPhase.AfterRestored);
// Registers the model routers in the user's folders with remote agent hosts. Only in the desktop app, where the user's home is a folder of this machine.
registerWorkbenchContribution2(AgentHostModelRouterRegistrar.ID, AgentHostModelRouterRegistrar, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(OpenWorkspaceInAgentsContribution.ID, OpenWorkspaceInAgentsContribution, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(AgentsWindowInvitationContribution.ID, AgentsWindowInvitationContribution, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(CopilotHarnessIntroductionContribution.ID, CopilotHarnessIntroductionContribution, WorkbenchPhase.Eventually);`,
		`// Stripped: Open in Agents titlebar hexagon icon, Agents Window actions/invitations, Voice Chat, Model Routers, and Copilot Harness Intro`,
		'Remove TitleBar Agents hexagon icon, Agents Window actions, and Voice Chat'
	);

	// 8. Remove CommandCenter Agents Status & TitleBar Chat menu items
	replaceExact(
		'src/vs/workbench/contrib/chat/browser/agentSessions/experiments/agentSessionsExperiments.contribution.ts',
		`registerWorkbenchContribution2(AgentTitleBarStatusRendering.ID, AgentTitleBarStatusRendering, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(AgentSessionReadyContribution.ID, AgentSessionReadyContribution, WorkbenchPhase.AfterRestored);

// Register Agent Status as a menu item in the command center (alongside the search box, not replacing it)
MenuRegistry.appendMenuItem(MenuId.CommandCenter, {
	submenu: MenuId.AgentsTitleBarControlMenu,
	title: localize('agentsControl', "Agents"),
	icon: Codicon.chatSparkle,
	when: ContextKeyExpr.and(
		ChatContextKeys.enabled,
		ContextKeyExpr.notEquals(\`config.\${ChatConfiguration.AgentStatusEnabled}\`, 'hidden'),
		ContextKeyExpr.notEquals(\`config.\${ChatConfiguration.AgentStatusEnabled}\`, false),
		InEditorZenModeContext.negate()
	),
	order: 10002 // to the right of the chat button
});

// Add to the global title bar if command center is disabled
MenuRegistry.appendMenuItem(MenuId.TitleBar, {
	submenu: MenuId.ChatTitleBarMenu,
	title: localize('title4', "Chat"),
	group: 'navigation',
	icon: Codicon.chatSparkle,
	when: ContextKeyExpr.and(
		ChatContextKeys.supported,
		ContextKeyExpr.and(
			ChatContextKeys.Setup.hidden.negate(),
		),
		ContextKeyExpr.has('config.window.commandCenter').negate(),
	),
	order: 1
});`,
		`// Stripped: CommandCenter Agents Status and TitleBar Chat buttons`,
		'Remove CommandCenter Agents Status and TitleBar Chat buttons'
	);

	// 9. Prevent Agents/Sessions Window ("What are we building?") from ever opening
	replaceExact(
		'src/vs/platform/windows/electron-main/windowsMainService.ts',
		`	async openAgentsWindow(openConfig: IOpenConfiguration, folderUri?: URI, reveal?: URI | 'new', source?: AgentsWindowOpenSource, folderUriIsDefault = false, draft?: IAgentsWindowDraft, onboardingSessionResource?: URI, revealRemoteAuthority?: string, workspace?: IAgentsWindowWorkspace): Promise<ICodeWindow[]> {
		this.logService.trace('windowsManager#openAgentsWindow');`,
		`	async openAgentsWindow(openConfig: IOpenConfiguration, folderUri?: URI, reveal?: URI | 'new', source?: AgentsWindowOpenSource, folderUriIsDefault = false, draft?: IAgentsWindowDraft, onboardingSessionResource?: URI, revealRemoteAuthority?: string, workspace?: IAgentsWindowWorkspace): Promise<ICodeWindow[]> {
		this.logService.trace('windowsManager#openAgentsWindow (blocked)');
		return [];`,
		'Hard-block openAgentsWindow in WindowsMainService'
	);

	// 10. Do not start AgentHost (Copilot Fusion / Claude / Codex host) on workbench restore
	replaceExact(
		'src/vs/workbench/contrib/chat/browser/agentSessions/agentHost/agentHost.contribution.ts',
		`registerWorkbenchContribution2(AgentHostContribution.ID, AgentHostContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(AgentHostExistingSessionHarnessPickerEnablement.ID, AgentHostExistingSessionHarnessPickerEnablement, WorkbenchPhase.BlockRestore);
registerWorkbenchContribution2(CopilotConfigSlashSubmitHandlerContribution.ID, CopilotConfigSlashSubmitHandlerContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(CopilotAgentSlashSubmitHandler.ID, CopilotAgentSlashSubmitHandler, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(AgentHostSessionListContribution.ID, AgentHostSessionListContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(AgentHostOpenSessionLinkOpenerContribution.ID, AgentHostOpenSessionLinkOpenerContribution, WorkbenchPhase.BlockStartup);
registerWorkbenchContribution2(AgentHostTerminalContribution.ID, AgentHostTerminalContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(AgentHostCopilotCliSettingsContribution.ID, AgentHostCopilotCliSettingsContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(AgentHostSignedOutCompatibilityContribution.ID, AgentHostSignedOutCompatibilityContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(AgentHostSignedOutModelsNotificationContribution.ID, AgentHostSignedOutModelsNotificationContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(AgentHostRemoteByokNotificationContribution.ID, AgentHostRemoteByokNotificationContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(AgentHostSdkSetupNotificationContribution.ID, AgentHostSdkSetupNotificationContribution, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(AgentHostSandboxNotifications.ID, AgentHostSandboxNotifications, WorkbenchPhase.AfterRestored);
registerWorkbenchContribution2(AgentHostModelSourceRegistrar.ID, AgentHostModelSourceRegistrar, WorkbenchPhase.AfterRestored);`,
		`// Stripped: AgentHost workbench contributions (never launch Copilot/Claude/Codex agent host)`,
		'Disable all AgentHost workbench contributions'
	);

	// 11. Remove standalone AI/Voice/MCP-view/Onboarding/Tunnel/Telemetry entrypoints from workbench mains
	replaceExact(
		'src/vs/workbench/workbench.common.main.ts',
		`import './contrib/chat/browser/chat.view.contribution.js';`,
		`// Stripped: import './contrib/chat/browser/chat.view.contribution.js';`,
		'Remove AgentPluginsViewsContribution from workbench.common.main.ts'
	);

	replaceExact(
		'src/vs/workbench/workbench.common.main.ts',
		`// Copilot Voice
import './contrib/agentsVoice/browser/agentsVoice.contribution.js';
import './contrib/mcp/browser/mcp.contribution.js';
import './contrib/mcp/browser/mcp.view.contribution.js';`,
		`// Stripped: Copilot Voice & MCP views
import './contrib/mcp/browser/mcp.contribution.js';`,
		'Remove Copilot Voice and MCP views from workbench.common.main.ts'
	);

	replaceExact(
		'src/vs/workbench/workbench.common.main.ts',
		`import './contrib/chat/browser/onboarding/modelPickerTryout.contribution.js';
import './contrib/chat/browser/onboarding/agentsWindowTryouts.contribution.js';
import './contrib/chat/browser/onboarding/chatInputSpotlightTour.js';
import './contrib/chat/browser/onboarding/agentPickerSpotlight.contribution.js';`,
		`// Stripped: AI/Agents onboarding tryouts and spotlights`,
		'Remove AI/Agents onboarding spotlights from workbench.common.main.ts'
	);

	replaceExact(
		'src/vs/workbench/workbench.common.main.ts',
		`// Remote Coding Agents
import './contrib/remoteCodingAgents/browser/remoteCodingAgents.contribution.js';`,
		`// Stripped: Remote Coding Agents`,
		'Remove Remote Coding Agents from workbench.common.main.ts'
	);

	replaceExact(
		'src/vs/workbench/workbench.common.main.ts',
		`// Bracket Pair Colorizer 2 Telemetry
import './contrib/bracketPairColorizer2Telemetry/browser/bracketPairColorizer2Telemetry.contribution.js';`,
		`// Stripped: Bracket Pair Colorizer 2 Telemetry`,
		'Remove Bracket Pair Colorizer 2 Telemetry from workbench.common.main.ts'
	);

	replaceExact(
		'src/vs/workbench/workbench.common.main.ts',
		`// AI Tool Usage
import './contrib/aiToolUsage/browser/aiToolUsage.contribution.js';`,
		`// Stripped: AI Tool Usage`,
		'Remove AI Tool Usage from workbench.common.main.ts'
	);

	replaceExact(
		'src/vs/workbench/workbench.desktop.main.ts',
		`// AI Tool Usage
import './contrib/aiToolUsage/electron-browser/aiToolUsage.contribution.js';`,
		`// Stripped: AI Tool Usage (desktop)`,
		'Remove AI Tool Usage from workbench.desktop.main.ts'
	);

	replaceExact(
		'src/vs/workbench/workbench.desktop.main.ts',
		`// Remote Tunnel
import './contrib/remoteTunnel/electron-browser/remoteTunnel.contribution.js';

// Chat
import './contrib/chat/electron-browser/chat.contribution.js';
import './contrib/chat/electron-browser/tunnelHost.contribution.js';

// Sessions
import './contrib/sessions/electron-browser/shareThisComputer.contribution.js';`,
		`// Stripped: Remote Tunnel, Tunnel Host, Share This Computer
import './contrib/chat/electron-browser/chat.contribution.js';`,
		'Remove Remote Tunnel, Tunnel Host, and Share This Computer from workbench.desktop.main.ts'
	);
}

function patchAppIcons(): void {
	console.log('==> Installing custom Code - SF5 app icon and workbench SVGs...');
	const iconAssetsDir = path.join(import.meta.dirname, 'assets', 'icon');
	const copies: ReadonlyArray<readonly [string, string]> = [
		['code.icns', 'resources/darwin/code.icns'],
		['code-icon.svg', 'src/vs/workbench/browser/media/code-icon.svg'],
		['letterpress-dark.svg', 'src/vs/workbench/browser/parts/editor/media/letterpress-dark.svg'],
		['letterpress-light.svg', 'src/vs/workbench/browser/parts/editor/media/letterpress-light.svg'],
		['letterpress-hcDark.svg', 'src/vs/workbench/browser/parts/editor/media/letterpress-hcDark.svg'],
		['letterpress-hcLight.svg', 'src/vs/workbench/browser/parts/editor/media/letterpress-hcLight.svg'],
	];
	for (const [srcName, dstRel] of copies) {
		const srcPath = path.join(iconAssetsDir, srcName);
		const dstPath = path.join(root, dstRel);
		if (!fs.existsSync(srcPath)) {
			throw new Error(`[strip.mts] Missing custom icon asset: ${srcPath}`);
		}
		fs.copyFileSync(srcPath, dstPath);
		console.log(`  [ok] ${srcName} -> ${dstRel}`);
	}
}

function main(): void {
	console.log(`Applying de-bloat pipeline to ${root}`);
	patchProductJson();
	patchAppIcons();
	patchBuildPipeline();
	patchTelemetryAndExperiments();
	patchAiCloudAndMarketplace();
	patchRemoveAllAiUi();
	console.log('All build-time strip transforms completed successfully.');
}

main();
