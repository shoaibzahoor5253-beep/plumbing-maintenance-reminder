import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const OFFICIAL_URL = 'https://www.theplumbingbrownsville.com/';

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(buf.subarray(0, 8).equals(pngSig), true, `${filePath} must be a valid PNG`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20)
  };
}

test('manifest.json is valid MV3 with minimal permissions and existing file references', () => {
  const manifestPath = path.join(ROOT, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, 'Plumbing Maintenance Reminder');
  assert.deepEqual(manifest.permissions, ['storage', 'alarms', 'notifications']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.homepage_url, undefined);

  // Verify icons and dimensions
  for (const [sizeStr, relPath] of Object.entries(manifest.icons)) {
    const abs = path.join(ROOT, relPath);
    assert.equal(fs.existsSync(abs), true, `Missing icon: ${relPath}`);
    const dims = readPngDimensions(abs);
    assert.equal(dims.width, Number(sizeStr));
    assert.equal(dims.height, Number(sizeStr));
  }

  assert.equal(fs.existsSync(path.join(ROOT, manifest.action.default_popup)), true);
  assert.equal(fs.existsSync(path.join(ROOT, manifest.background.service_worker)), true);
  assert.equal(fs.existsSync(path.join(ROOT, manifest.options_ui.page)), true);
});

test('official website URL is present in all required locations with proper link attributes', () => {
  const requiredFiles = [
    'index.html',
    'README.md',
    'src/popup/popup.html',
    'src/options/options.html',
    'docs/store-listing.md',
    'docs/privacy-policy.md'
  ];

  for (const rel of requiredFiles) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(
      content.includes(OFFICIAL_URL),
      true,
      `Exact URL ${OFFICIAL_URL} missing in ${rel}`
    );
  }

  // HTML external anchors must use target="_blank" and rel="noopener noreferrer"
  for (const htmlFile of ['index.html', 'src/popup/popup.html', 'src/options/options.html']) {
    const html = fs.readFileSync(path.join(ROOT, htmlFile), 'utf8');
    const anchorMatches = html.match(/<a\b[^>]*theplumbingbrownsville\.com[^>]*>/g) || [];
    assert.ok(anchorMatches.length > 0, `Expected anchor tag in ${htmlFile}`);
    for (const tag of anchorMatches) {
      assert.match(tag, /target="_blank"/, `Missing target="_blank" in ${htmlFile}: ${tag}`);
      assert.match(
        tag,
        /rel="noopener noreferrer"/,
        `Missing rel="noopener noreferrer" in ${htmlFile}: ${tag}`
      );
    }
  }

  // Popup JS must open external website via chrome.tabs.create
  const popupJs = fs.readFileSync(path.join(ROOT, 'src/popup/popup.js'), 'utf8');
  assert.match(popupJs, /chrome\.tabs\.create\(\{\s*url:\s*OFFICIAL_WEBSITE\s*\}\)/);
});

test('security and privacy checks: no eval, innerHTML, external scripts, or timer-based scheduling', () => {
  const runtimeFiles = [
    'src/popup/popup.html',
    'src/popup/popup.js',
    'src/options/options.html',
    'src/options/options.js',
    'src/background/service-worker.js',
    'src/utils/storage.js',
    'src/utils/reminders.js',
    'src/utils/validation.js'
  ];

  for (const rel of runtimeFiles) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(/\beval\s*\(/.test(content), false, `Found eval() in ${rel}`);
    assert.equal(/\bnew\s+Function\b/.test(content), false, `Found new Function in ${rel}`);
    assert.equal(/\.innerHTML\b/.test(content), false, `Found innerHTML in ${rel}`);
    assert.equal(/https?:\/\/[^"'\s]*\.(js|css)/i.test(content), false, `Found remote script/CSS in ${rel}`);
  }

  const swContent = fs.readFileSync(path.join(ROOT, 'src/background/service-worker.js'), 'utf8');
  assert.equal(/\bsetTimeout\s*\(/.test(swContent), false, 'Service worker must not use setTimeout');
  assert.equal(/\bsetInterval\s*\(/.test(swContent), false, 'Service worker must not use setInterval');
});
