import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const productName = 'LynxCodeDocs';
if (process.platform !== 'darwin') throw new Error('Run this script on macOS.');
const test = process.argv.includes('--test-package');
const arch = process.argv.includes('--arm64') ? 'arm64' : 'x64';
const machArch = arch === 'x64' ? 'x86_64' : 'arm64';
const identity = process.env.CSC_NAME?.replace(/^Developer ID Application:\s*/, '');
const appDirectory = arch === 'x64' ? 'mac' : 'mac-arm64';
if (!test && !process.env.CSC_NAME) throw new Error('Set CSC_NAME to your Developer ID Application identity, or use --test-package for local testing.');
if (!test && !process.env.APPLE_KEYCHAIN_PROFILE && !(process.env.APPLE_ID && process.env.APPLE_APP_SPECIFIC_PASSWORD && process.env.APPLE_TEAM_ID) && !(process.env.APPLE_API_KEY && process.env.APPLE_API_KEY_ID && process.env.APPLE_API_ISSUER)) throw new Error('Configure Apple notarization credentials before making a distribution package.');
const release = path.join(root, '.release');
const work = path.join(release, arch === 'x64' ? 'mac-build' : 'mac-build-arm64');
const stage = path.join(work, 'app');
const tools = path.join(work, 'tools');
const npmTool = path.join(work, 'npm');
function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', env: process.env });
  if (result.error || result.status !== 0) throw result.error || new Error(`${command} failed (${result.status})`);
}
await fs.mkdir(work, { recursive: true });
for (const dir of [tools, npmTool]) {
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ private: true, type: 'module' }));
}
// Pin packaging tools independently of the host npm version.
run('npm', ['install', '--prefix', npmTool, '--no-audit', '--no-fund', 'npm@10.9.2']);
const npmCli = path.join(npmTool, 'node_modules/npm/bin/npm-cli.js');
function npm(args) { run(process.execPath, [npmCli, ...args]); }
npm(['install', '--prefix', tools, '--no-audit', '--no-fund', 'electron-builder@26.0.12']);
// Prepare Electron explicitly so app-builder cannot substitute its own download URL.
const electronName = `electron-v33.4.11-darwin-${arch}.zip`;
const electronZip = path.join(work, electronName);
const electronChecksums = path.join(work, 'electron-SHASUMS256.txt');
const mirror = process.env.ELECTRON_MIRROR || 'https://github.com/electron/electron/releases/download/';
const versionDirectory = process.env.ELECTRON_MIRROR ? (process.env.ELECTRON_CUSTOM_DIR || 'v33.4.11') : 'v33.4.11';
const electronBase = `${mirror.replace(/\/+$/, '')}/${versionDirectory}/`;
console.log(`Electron source: ${electronBase}${electronName}`);
run('curl', ['--fail', '--location', '--retry', '3', '--output', electronChecksums, electronBase + 'SHASUMS256.txt']);
const electronExpected = (await fs.readFile(electronChecksums, 'utf8')).split('\n').find(line => line.trim().endsWith(electronName))?.split(/\s+/)[0];
if (!electronExpected) throw new Error('Electron checksum entry missing');
const electronHash = async () => crypto.createHash('sha256').update(await fs.readFile(electronZip)).digest('hex');
if (await electronHash().catch(() => '') !== electronExpected) {
  run('curl', ['--fail', '--location', '--retry', '3', '--output', electronZip, electronBase + electronName]);
}
if (await electronHash() !== electronExpected) throw new Error('Electron download checksum mismatch');
const electronDist = path.join(work, `electron-darwin-${arch}`);
await fs.rm(electronDist, { recursive: true, force: true });
await fs.mkdir(electronDist, { recursive: true });
run('ditto', ['-x', '-k', electronZip, electronDist]);
await fs.access(path.join(electronDist, 'Electron.app/Contents/MacOS/Electron'));
run('lipo', [path.join(electronDist, 'Electron.app/Contents/MacOS/Electron'), '-verify_arch', machArch]);
npm(['run', 'build']);
await fs.rm(stage, { recursive: true, force: true });
await fs.mkdir(stage, { recursive: true });
for (const dir of ['dist', 'electron']) await fs.cp(path.join(root, dir), path.join(stage, dir), { recursive: true });
for (const file of ['stats.html', 'stats.html.gz']) await fs.rm(path.join(stage, 'dist', file), { force: true });
for (const file of ['LICENSE', 'NOTICE', 'TRADEMARKS.md']) await fs.copyFile(path.join(root, file), path.join(stage, file));
await fs.writeFile(path.join(stage, 'package.json'), JSON.stringify({ name: pkg.name, version: pkg.version, private: true, main: pkg.main, description: pkg.description, author: pkg.author, license: pkg.license }));
const config = {
  appId: 'org.genrev.desktop', productName, electronVersion: '33.4.11', asar: true, npmRebuild: false,
  electronDist,
  directories: { app: stage, output: release, buildResources: path.join(root, 'electron/build') },
  files: ['dist/**/*', 'electron/**/*', 'package.json', 'LICENSE', 'NOTICE', 'TRADEMARKS.md'],
  mac: { target: [{ target: 'dmg', arch: [arch] }], icon: path.join(root, 'electron/build/icon.png'), identity: test ? '-' : identity, hardenedRuntime: !test, notarize: !test, category: 'public.app-category.productivity' },
  artifactName: `LynxCodeDocs-mac-${arch}-${pkg.version}.dmg`,
};
const configPath = path.join(work, 'electron-builder.json');
if (test) {
  const entitlements = path.join(work, 'entitlements.test.plist');
  await fs.writeFile(entitlements, '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>com.apple.security.cs.allow-jit</key><true/><key>com.apple.security.cs.disable-library-validation</key><true/></dict></plist>');
  config.mac.entitlements = entitlements;
  config.mac.entitlementsInherit = entitlements;
}
await fs.writeFile(configPath, JSON.stringify(config, null, 2));
run(process.execPath, [path.join(tools, 'node_modules/electron-builder/cli.js'), '--config', configPath, '--mac', `--${arch}`, '--publish', 'never']);
const app = path.join(release, appDirectory, `${productName}.app`);
await fs.access(path.join(app, 'Contents/Resources/app.asar'));
run('lipo', [path.join(app, 'Contents/MacOS', productName), '-verify_arch', machArch]);
if (process.arch !== arch) console.log('Cross-build completed. Test on a Mac with the target architecture before publishing.');
if (!test) {
  run('xcrun', ['stapler', 'validate', app]);
  run('spctl', ['--assess', '--type', 'execute', '--verbose', app]);
}
console.log(`Created ${path.join(release, `LynxCodeDocs-mac-${arch}-${pkg.version}.dmg`)}`);
if (test) console.log('Local test package only. This package has not been Developer ID signed or notarized.');

const artifact = path.join(release, `LynxCodeDocs-mac-${arch}-${pkg.version}.dmg`);
if (!test) {
  // The app's notarization ticket does not cover the subsequently created DMG.
  const credentials = process.env.APPLE_KEYCHAIN_PROFILE
    ? ['--keychain-profile', process.env.APPLE_KEYCHAIN_PROFILE]
    : process.env.APPLE_API_KEY && process.env.APPLE_API_KEY_ID && process.env.APPLE_API_ISSUER
      ? ['--key', process.env.APPLE_API_KEY, '--key-id', process.env.APPLE_API_KEY_ID, '--issuer', process.env.APPLE_API_ISSUER]
      : ['--apple-id', process.env.APPLE_ID, '--password', process.env.APPLE_APP_SPECIFIC_PASSWORD, '--team-id', process.env.APPLE_TEAM_ID];
  const submission = spawnSync('xcrun', ['notarytool', 'submit', artifact, ...credentials, '--wait', '--output-format', 'json'], { cwd: root, encoding: 'utf8', env: process.env });
  if (submission.error || submission.status !== 0) {
    throw submission.error || new Error(`DMG notarization failed: ${submission.stderr || submission.stdout}`);
  }
  const result = JSON.parse(submission.stdout);
  if (result.status !== 'Accepted') throw new Error(`DMG notarization ${result.status}; submission ID: ${result.id}. Inspect it with xcrun notarytool log.`);
  console.log(`DMG notarization accepted: ${result.id}`);
  run('xcrun', ['stapler', 'staple', artifact]);
  run('xcrun', ['stapler', 'validate', artifact]);
}
const digest = crypto.createHash('sha256').update(await fs.readFile(artifact)).digest('hex');
const sumsFile = path.join(release, 'SHA256SUMS.txt');
const previous = await fs.readFile(sumsFile, 'utf8').catch(error => { if (error.code !== 'ENOENT') throw error; return ''; });
const lines = previous.split('\n').filter(line => line && !line.endsWith('  ' + path.basename(artifact)));
lines.push(`${digest}  ${path.basename(artifact)}`);
await fs.writeFile(sumsFile, lines.join('\n') + '\n');
console.log(`Package verified: ${artifact}\nSHA256: ${digest}`);
