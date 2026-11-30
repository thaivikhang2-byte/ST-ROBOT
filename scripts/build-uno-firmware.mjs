#!/usr/bin/env node
// Release-time compilation only. Browser USB flashing never starts Docker.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { getLabLearningPath } from '../frontend/src/modules/learning/LabLearningPaths.js';
import { inspectHex, COMPILER, BOARD } from '../hardware-compiler/compile.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = path.join(root, 'frontend/src/vendor/hardware/uno');
const sha = value => createHash('sha256').update(value).digest('hex');
const unique = new Map();
function add(source) { if (typeof source !== 'string' || !source.trim()) throw Error('An approved course program is missing'); unique.set(sha(source), source); }
for (const platform of ['wokwi', 'avr']) for (const project of getLabLearningPath('arduino', platform).projects) add(project.code.source);
const curriculum = JSON.parse(fs.readFileSync(path.join(root, 'ai-server/curriculum.json'), 'utf8'));
for (const lesson of curriculum.find(course => course.id === 'arduino').lessons) add(lesson.code);

if (process.argv.includes('--check')) {
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'));
  if (manifest.version !== 1 || manifest.board !== BOARD || manifest.compiler !== COMPILER
    || Object.keys(manifest.entries).sort().join(',') !== [...unique.keys()].sort().join(',')) throw Error('Uno prebuilt source catalog is stale; rebuild firmware');
  for (const [sourceHash, entry] of Object.entries(manifest.entries)) {
    if (entry.hexFile !== sourceHash + '.hex' || entry.board !== BOARD) throw Error('Invalid prebuilt target or filename');
    const hex = fs.readFileSync(path.join(directory, entry.hexFile), 'utf8');
    if (sha(hex) !== entry.hexSha256 || inspectHex(hex).flashBytes !== entry.flashBytes) throw Error('Uno prebuilt HEX integrity mismatch');
  }
  console.log(`PASS ${unique.size} exact-source Uno programs and verified prebuilt HEX files`);
  process.exit(0);
}

const option = process.argv.indexOf('--image');
const image = option >= 0 ? process.argv[option + 1] : 'strobot-hardware-compiler:test';
if (!image) throw Error('--image requires a locally built compiler image');
const inspect = spawnSync('docker', ['image', 'inspect', '--format', '{{.Id}}', image], { encoding: 'utf8', timeout: 10000 });
if (inspect.status !== 0 || !/^sha256:[0-9a-f]{64}$/.test(inspect.stdout.trim())) throw Error('Build the compiler first: docker build -t strobot-hardware-compiler:test hardware-compiler');
const immutableImage = inspect.stdout.trim();
const name = 'strobot-uno-prebuild-' + randomUUID();
const batch = `import {UnoCompiler} from '/app/compile.mjs';
const programs=JSON.parse(${JSON.stringify(JSON.stringify([...unique.entries()]))});
const compiler=new UnoCompiler();await compiler.cleanup();
for(const [expected,source] of programs){
 const result=await compiler.compile({board:'arduino-uno-r3',source});
 if(result.sourceHash!==expected)throw Error('Compiled source hash mismatch');
 console.log(JSON.stringify(result));
}
`;
let result;
try {
  result = spawnSync('docker', ['run', '--rm', '--name', name, '-i', '--network', 'none', '--memory=384m', '--cpus=1', '--pids-limit=64', immutableImage, 'node', '--input-type=module'],
    { cwd: root, input: batch, encoding: 'utf8', timeout: 420000, maxBuffer: 8 * 1024 * 1024 });
} finally {
  spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore', timeout: 15000 });
}
if (result.status !== 0) throw Error('Uno prebuild failed: ' + String(result.stderr || result.error?.message || '').slice(0, 2000));
const entries = {};
const outputs = [];
for (const line of result.stdout.trim().split('\n')) {
  const firmware = JSON.parse(line);
  if (!unique.has(firmware.sourceHash) || firmware.board !== BOARD || firmware.compiler !== COMPILER) throw Error('Unexpected compiler response');
  const inspected = inspectHex(firmware.hex);
  if (inspected.flashBytes !== firmware.flashBytes) throw Error('Compiler size mismatch');
  const hexFile = firmware.sourceHash + '.hex';
  entries[firmware.sourceHash] = { hexFile, hexSha256: sha(firmware.hex), board: BOARD, flashBytes: firmware.flashBytes, compiler: COMPILER };
  outputs.push([hexFile, firmware.hex]);
}
if (Object.keys(entries).length !== unique.size) throw Error('Missing compiled course firmware');
fs.mkdirSync(directory, { recursive: true });
for (const [file, hex] of outputs) fs.writeFileSync(path.join(directory, file), hex);
const manifest = { version: 1, board: BOARD, compiler: COMPILER, entries };
fs.writeFileSync(path.join(directory, 'manifest.json.tmp'), JSON.stringify(manifest, null, 2) + '\n');
fs.renameSync(path.join(directory, 'manifest.json.tmp'), path.join(directory, 'manifest.json'));
const provenance = { compiler: COMPILER, imageId: immutableImage,
  dockerfileSha256: sha(fs.readFileSync(path.join(root, 'hardware-compiler/Dockerfile'))),
  compilerSourceSha256: sha(fs.readFileSync(path.join(root, 'hardware-compiler/compile.mjs'))),
  programs: unique.size,
  verification: 'Real compilation in a disposable networkless Linux container, 384 MiB memory, one CPU; physical hardware not exercised.' };
fs.writeFileSync(path.join(directory, 'provenance.json'), JSON.stringify(provenance, null, 2) + '\n');
console.log(`Built ${unique.size} real Uno firmware images with exact UTF-8 source hashes`);
