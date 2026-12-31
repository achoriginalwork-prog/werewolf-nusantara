import fs from 'node:fs';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GH_CMD =
  process.env.GH_PATH ||
  'C:\\Users\\jawa\\.gemini\\config\\plugins\\github\\skills\\github\\scripts\\gh.cmd';
const FULL_REPO = 'achoriginalwork-prog/werewolf-nusantara';
const msg = process.argv.slice(2).join(' ') || 'feat: update Werewolf Nusantara app';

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
  const files = collectFiles(__dirname);
  console.log(`Uploading ${files.length} files to ${FULL_REPO} in parallel batches...`);

  const treeItems = [];
  const BATCH_SIZE = 8;
  for (let i = 0; i < files.length; i += BATCH_SIZE) {
    const slice = files.slice(i, i + BATCH_SIZE);
    const uploaded = await Promise.all(
      slice.map(async (file) => {
        let buf = fs.readFileSync(file.absPath);
        if (file.relPath === 'android/gradlew') {
          buf = Buffer.from(buf.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
        }
        const blobSha = await runGhAsync(
          ['api', '-X', 'POST', `repos/${FULL_REPO}/git/blobs`, '--input', '-', '--jq', '.sha'],
          JSON.stringify({ content: buf.toString('base64'), encoding: 'base64' })
        );
        return {
          path: file.relPath,
          mode: file.relPath === 'android/gradlew' ? '100755' : '100644',
          type: 'blob',
          sha: blobSha,
        };
      })
    );
    treeItems.push(...uploaded);
  }

  const treeSha = runGhSync(
    ['api', '-X', 'POST', `repos/${FULL_REPO}/git/trees`, '--input', '-', '--jq', '.sha'],
    JSON.stringify({ tree: treeItems })
  );

  const commitSha = runGhSync(
    ['api', '-X', 'POST', `repos/${FULL_REPO}/git/commits`, '--input', '-', '--jq', '.sha'],
    JSON.stringify({ message: msg, tree: treeSha, parents: [headSha] })
  );

  runGhSync(
    ['api', '-X', 'PATCH', `repos/${FULL_REPO}/git/refs/heads/main`, '--input', '-'],
    JSON.stringify({ sha: commitSha, force: true })
  );

  console.log(`✓ Update pushed (${commitSha.slice(0, 7)})! New APK will appear in ~1.5 minutes at:`);
  console.log(`  https://github.com/${FULL_REPO}/releases`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
