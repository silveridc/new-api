const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { createRequire } = require('node:module');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { FileMatcher } = require('app-builder-lib/out/fileMatcher');
const { parsePlistFile, savePlistFile } = require('app-builder-lib/out/util/plist');
const { AsarPackager } = require('app-builder-lib/out/asar/asarUtil');
const asar = require('@electron/asar');
const plist = require('plist');
const config = require('../package.json');

async function workspace(t) {
  const base = path.resolve(__dirname, '../node_modules/.cache/packaging-tests');
  await fs.mkdir(base, { recursive: true });
  const root = await fs.mkdtemp(path.join(base, 'run-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return root;
}

test('CommonJS plist consumers preserve Info.plist and project entitlements', async (t) => {
  const root = await workspace(t);
  const entitlements = await parsePlistFile(path.resolve(__dirname, '../entitlements.mac.plist'));
  assert.equal(entitlements['com.apple.security.cs.allow-jit'], true);
  assert.equal(entitlements['com.apple.security.network.server'], true);
  const info = {
    CFBundleIdentifier: config.build.appId,
    CFBundleName: 'New API & 桌面',
    CFBundleVersion: '1.0.0',
    CFBundleURLTypes: [{ CFBundleURLSchemes: ['newapi'] }],
    LSUIElement: false,
    ElectronAsarIntegrity: { 'Resources/app.asar': { algorithm: 'SHA256', hash: '1234' } },
    Entitlements: entitlements,
  };
  const file = path.join(root, 'Info.plist');
  await savePlistFile(file, info);
  assert.deepEqual(await parsePlistFile(file), info);
  for (const consumer of ['app-builder-lib', '@electron/osx-sign', '@electron/universal']) {
    const consumerRequire = createRequire(require.resolve(consumer));
    const api = consumerRequire('plist');
    assert.deepEqual(api.parse(api.build(info)), info, consumer);
  }
  const data = { Created: new Date('2026-01-01T00:00:00Z'), Data: new Uint8Array([0, 127, 255]) };
  assert.deepEqual(plist.parse(plist.build(data)), data);
  assert.deepEqual(plist.parse(plist.buildBinary(info)), info);
});

test('osx-sign parses provisioning profiles and rewrites sandbox entitlements', async (t) => {
  const root = await workspace(t);
  const signingDir = path.dirname(require.resolve('@electron/osx-sign'));
  const signingUtil = require(path.join(signingDir, 'util.js'));
  const { getProvisioningProfile } = require(path.join(signingDir, 'util-provisioning-profiles.js'));
  const { preAutoEntitlements } = require(path.join(signingDir, 'util-entitlements.js'));
  const profileData = {
    Name: 'Packaging regression fixture',
    ProvisionsAllDevices: true,
    Entitlements: { 'com.apple.developer.team-identifier': 'TESTTEAM' },
  };
  // Only the macOS security subprocess is replaced; osx-sign performs the real plist parse.
  t.mock.method(signingUtil, 'execFileAsync', async (command, args) => {
    assert.equal(command, 'security');
    assert.deepEqual(args, ['cms', '-D', '-i', 'fixture.provisionprofile']);
    return plist.build(profileData);
  });
  const profile = await getProvisioningProfile('fixture.provisionprofile');
  assert.deepEqual(profile.message, profileData);
  assert.deepEqual(profile.platforms, ['darwin']);

  t.mock.method(os, 'tmpdir', () => root);
  const app = path.join(root, 'Fixture.app');
  await fs.mkdir(path.join(app, 'Contents'), { recursive: true });
  const infoPath = path.join(app, 'Contents/Info.plist');
  await savePlistFile(infoPath, { CFBundleIdentifier: config.build.appId });
  const entitlementsPath = path.join(root, 'sandbox.plist');
  await savePlistFile(entitlementsPath, { 'com.apple.security.app-sandbox': true });
  const generated = await preAutoEntitlements(
    { app },
    { entitlements: entitlementsPath },
    { provisioningProfile: profile },
  );
  assert.equal((await parsePlistFile(infoPath)).ElectronTeamID, 'TESTTEAM');
  assert.deepEqual(await parsePlistFile(generated), {
    'com.apple.security.app-sandbox': true,
    'com.apple.application-identifier': 'TESTTEAM.' + config.build.appId,
    'com.apple.developer.team-identifier': 'TESTTEAM',
    'com.apple.security.application-groups': ['TESTTEAM.' + config.build.appId],
  });
});

test('builder file filters include app assets and respect braces, dots and exclusions', async (t) => {
  const root = await workspace(t);
  const isFile = { isDirectory: () => false };
  const appFilter = new FileMatcher(root, root, (value) => value, config.build.files).createFilter();
  for (const file of config.build.files) {
    assert.equal(appFilter(path.join(root, file), isFile), true, file);
  }
  for (const file of ['README.md', 'test/packaging.test.cjs', '.env', 'node_modules/example/index.js']) {
    assert.equal(appFilter(path.join(root, file), isFile), false, file);
  }
  const filter = new FileMatcher(root, root, (value) => value,
    ['**/*.{js,png}', '!**/*.test.js', '!private{,/**/*}']).createFilter();
  for (const [file, expected] of [
    ['nested/preload.js', true], ['.hidden/icon.png', true], ['main.test.js', false],
    ['nested/readme.txt', false], ['private/main.js', false],
  ]) {
    assert.equal(filter(path.join(root, file), isFile), expected, file);
  }
});

test('asar glob crawling, unpacking and builder streaming archives round-trip', { timeout: 15000 }, async (t) => {
  const root = await workspace(t);
  const src = path.join(root, 'source');
  const entries = new Map([
    ['package.json', JSON.stringify({ name: config.name, version: config.version, main: 'main.js' })],
    ['main.js', 'require("./preload.js");\n'],
    ['preload.js', 'module.exports = "桌面";\n'],
    ['.hidden/data.txt', 'hidden asset'],
    ['native/addon.node', Buffer.from([0, 1, 2, 255])],
  ]);
  const metadata = new Map();
  for (const [name, content] of entries) {
    const file = path.join(src, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content);
    metadata.set(file, await fs.lstat(file));
  }
  const archive = path.join(root, 'crawl.asar');
  await asar.createPackageWithOptions(src, archive, { unpack: '*.node' });
  const destination = path.join(root, 'resources');
  const builder = new AsarPackager({ info: { getWorkspaceRoot: async () => root } }, {
    defaultDestination: destination,
    resourcePath: destination,
    options: { smartUnpack: false },
    unpackPattern: (file) => file.endsWith('.node'),
  });
  await builder.pack([{ src, destination, files: [...metadata.keys()], metadata }]);
  for (const file of [archive, path.join(destination, 'app.asar')]) {
    assert.equal(asar.statFile(file, 'native/addon.node').unpacked, true);
    const extracted = path.join(root, path.basename(file) + '-extracted');
    asar.extractAll(file, extracted);
    for (const [name, content] of entries) {
      assert.deepEqual(asar.extractFile(file, name), Buffer.from(content), name);
      assert.deepEqual(await fs.readFile(path.join(extracted, name)), Buffer.from(content), name);
    }
  }
  const universalRequire = createRequire(require.resolve('@electron/universal'));
  const { generateAsarIntegrity } = universalRequire('./asar-utils.js');
  const integrity = generateAsarIntegrity(archive);
  assert.equal(integrity.algorithm, 'SHA256');
  assert.match(integrity.hash, /^[a-f0-9]{64}$/);
});
