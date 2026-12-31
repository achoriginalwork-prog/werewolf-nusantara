import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GH_CMD =
  process.env.GH_PATH ||
  path.join(
    os.homedir(),
    '.gemini',
    'config',
    'plugins',
    'github',
    'skills',
    'github',
    'scripts',
    'gh.cmd'
  );
const FULL_REPO = 'achoriginalwork-prog/werewolf-nusantara';
const msg = process.argv.slice(2).join(' ') || 'feat: update Awas Serigala! Auuu app';

function runGhSync(args, inputStr) {
  return execFileSync('cmd.exe', ['/c', GH_CMD, ...args], {
    encoding: 'utf8',
    input: inputStr,
    maxBuffer: 50 * 1024 * 1024,
  }).trim();
}

function runGhAsync(args, inputStr) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'cmd.exe',
      ['/c', GH_CMD, ...args],
      { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        resolve(stdout.trim());
      }
    );
    if (inputStr && child.stdin) {
      child.stdin.write(inputStr);
      child.stdin.end();
    }
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function uploadBlobWithRetry(buf, relPath, retries = 4) {
  const payload = JSON.stringify({ content: buf.toString('base64'), encoding: 'base64' });
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await runGhAsync(
        ['api', '-X', 'POST', `repos/${FULL_REPO}/git/blobs`, '--input', '-', '--jq', '.sha'],
        payload
      );
    } catch (err) {
      if (attempt === retries) throw new Error(`Failed uploading ${relPath}: ${err.message}`);
      await sleep(attempt * 1500);
    }
  }
}

function gitBlobSha(buf) {
  const header = Buffer.from(`blob ${buf.length}\0`, 'utf8');
  return crypto.createHash('sha1').update(header).update(buf).digest('hex');
}

// 1. Download persistent keystore from GitHub if not yet saved locally
const localKeystore = path.join(__dirname, 'android', 'app', 'werewolf-signing.jks');
if (!fs.existsSync(localKeystore)) {
  try {
    const b64Key = runGhSync([
      'api',
      `repos/${FULL_REPO}/contents/android/app/werewolf-signing.jks?ref=main`,
      '--jq',
      '.content',
    ]);
    if (b64Key) {
      fs.writeFileSync(localKeystore, Buffer.from(b64Key.replace(/\s+/g, ''), 'base64'));
      console.log('✓ Synced persistent Android signing key locally.');
    }
  } catch {
    // Will be generated on first CI run if missing
  }
}

const IGNORE_PREFIXES = [
  'node_modules/',
  'dist/',
  '.git/',
  'Werewolf-Nusantara',
  'Awas-Serigala-Auuu',
  'android/.gradle/',
  'android/build/',
  'android/app/build/',
  'android/local.properties',
  'android/capacitor-cordova-android-plugins/',
  'android/app/src/main/assets/public/',
  'android/app/src/main/assets/capacitor.config.json',
  'android/app/src/main/assets/capacitor.plugins.json',
  'android/app/src/main/res/xml/config.xml',
];

function collectFiles(dir, relBase = '') {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  let results = [];
  for (const ent of entries) {
    const relPath = relBase ? `${relBase}/${ent.name}` : ent.name;
    if (
      IGNORE_PREFIXES.some(
        (pref) => relPath === pref.replace(/\/$/, '') || relPath.startsWith(pref)
      )
    ) {
      continue;
    }
    const absPath = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      results = results.concat(collectFiles(absPath, relPath));
    } else if (ent.isFile()) {
      results.push({ relPath, absPath });
    }
  }
  return results;
}

async function main() {
  const headSha = runGhSync(['api', `repos/${FULL_REPO}/git/ref/heads/main`, '--jq', '.object.sha']);
  const headTreeSha = runGhSync([
    'api',
    `repos/${FULL_REPO}/git/commits/${headSha}`,
    '--jq',
    '.tree.sha',
  ]);
  const remoteTreeJson = JSON.parse(
    runGhSync(['api', `repos/${FULL_REPO}/git/trees/${headTreeSha}?recursive=1`])
  );
  const remoteBlobs = new Map();
  for (const item of remoteTreeJson.tree || []) {
    if (item.type === 'blob') {
      remoteBlobs.set(item.path, { sha: item.sha, mode: item.mode });
    }
  }

  const files = collectFiles(__dirname);
  const changedFiles = [];

  for (const file of files) {
    let buf = fs.readFileSync(file.absPath);
    if (file.relPath === 'android/gradlew') {
      buf = Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
    }
    const mode = file.relPath === 'android/gradlew' ? '100755' : '100644';
    const localSha = gitBlobSha(buf);
    const remote = remoteBlobs.get(file.relPath);
    if (!remote || remote.sha !== localSha || remote.mode !== mode) {
      changedFiles.push({ relPath: file.relPath, buf, mode });
    }
  }

  console.log(
    `Uploading ${changedFiles.length} changed/new files (out of ${files.length}) to ${FULL_REPO}...`
  );

  const treeItems = [];
  const BATCH_SIZE = 2;
  for (let i = 0; i < changedFiles.length; i += BATCH_SIZE) {
    const slice = changedFiles.slice(i, i + BATCH_SIZE);
    const uploaded = await Promise.all(
      slice.map(async (file) => {
        const blobSha = await uploadBlobWithRetry(file.buf, file.relPath);
        return {
          path: file.relPath,
          mode: file.mode,
          type: 'blob',
          sha: blobSha,
        };
      })
    );
    treeItems.push(...uploaded);
    if (i + BATCH_SIZE < changedFiles.length) {
      await sleep(150);
    }
  }

  if (treeItems.length === 0) {
    console.log('No file changes detected compared to remote main.');
    return;
  }

  const treeSha = runGhSync(
    ['api', '-X', 'POST', `repos/${FULL_REPO}/git/trees`, '--input', '-', '--jq', '.sha'],
    JSON.stringify({ base_tree: headTreeSha, tree: treeItems })
  );

  const commitSha = runGhSync(
    ['api', '-X', 'POST', `repos/${FULL_REPO}/git/commits`, '--input', '-', '--jq', '.sha'],
    JSON.stringify({ message: msg, tree: treeSha, parents: [headSha] })
  );

  runGhSync(
    ['api', '-X', 'PATCH', `repos/${FULL_REPO}/git/refs/heads/main`, '--input', '-'],
    JSON.stringify({ sha: commitSha })
  );

  console.log(`✓ Update pushed (${commitSha.slice(0, 7)})! New APK will appear in ~1.5 minutes at:`);
  console.log(`  https://github.com/${FULL_REPO}/releases`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
