import {WASM_VENDOR, loadWasmToolAssets} from './wasm-assets.mjs';

// Only pinned tools are imported. Untrusted source sees Emscripten's MEMFS,
// never NODEFS, the parent's environment, filesystem or network.
process.once('message', async ({tool, args, extraFiles, output}) => {
if (!['cc1plus', 'as', 'ld', 'objcopy'].includes(tool)) throw Error('Unsupported compiler stage');
globalThis.fetch = async () => { throw Error('Compiler network access disabled'); };
const logs = [];
const collect = byte => { if (logs.length < 65536 && byte !== null) logs.push(byte); };
try {
  const {files, binary} = await loadWasmToolAssets(tool);
  const {default: create} = await import(new URL(tool + '.mjs', WASM_VENDOR));
  const module = await create({noInitialRun: true, wasmBinary: binary,
    stdin: () => null, stdout: collect, stderr: collect,
    print: value => { for (const byte of Buffer.from(String(value) + '\n')) collect(byte); },
    printErr: value => { for (const byte of Buffer.from(String(value) + '\n')) collect(byte); }});
  const FS = module.FS, mem = FS.filesystems.MEMFS;
  if (Object.keys(FS.filesystems).join(',') !== 'MEMFS') throw Error('Unexpected compiler filesystem');
  let allocated = 0;
  const charge = bytes => {
    if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > 16 * 1024 * 1024 || allocated + bytes > 48 * 1024 * 1024)
      throw new FS.ErrnoError(22); // Emscripten EFBIG: bounded virtual file storage.
    allocated += bytes;
  };
  const expand = mem.expandFileStorage, resize = mem.resizeFileStorage, write = mem.stream_ops.write;
  mem.expandFileStorage = (node, bytes) => {
    const previous = node.contents?.length || 0;
    if (previous < bytes) {
      let capacity = Math.max(bytes, previous * (previous < 1024 * 1024 ? 2 : 1.125) >>> 0);
      if (previous) capacity = Math.max(capacity, 256);
      charge(capacity);
    }
    return expand(node, bytes);
  };
  mem.resizeFileStorage = (node, bytes) => {
    if (node.usedBytes !== bytes && bytes) charge(bytes);
    return resize(node, bytes);
  };
  const boundedWrite = (stream, buffer, offset, length, position) => {
    if (!Number.isSafeInteger(position) || position < 0 || position + length > 16 * 1024 * 1024) throw new FS.ErrnoError(22);
    if (length && stream.node.usedBytes === 0 && position === 0) charge(length);
    return write(stream, buffer, offset, length, position, false);
  };
  mem.stream_ops.write = mem.ops_table.file.stream.write = boundedWrite;
  for (const [path, data] of [...files, ...extraFiles]) {
    FS.mkdirTree(path.slice(0, path.lastIndexOf('/')));
    FS.writeFile(path, data); FS.chmod(path, 0o444);
  }
  FS.mkdirTree('/work');
  let code = 0;
  try { code = module.callMain(args) || 0; }
  catch (error) { if (typeof error.status === 'number') code = error.status; else throw error; }
  let bytes;
  if (!code) {
    const size = FS.stat(output).size;
    if (size > 16 * 1024 * 1024) throw Error('Compiler output exceeded limit');
    bytes = FS.readFile(output);
  }
  process.send({code, logs: Buffer.from(logs).toString('utf8'), bytes});
} catch (error) {
  process.send({code: 1, logs: Buffer.from(logs).toString('utf8'), failure: error?.name || 'CompilerError'});
}
});
