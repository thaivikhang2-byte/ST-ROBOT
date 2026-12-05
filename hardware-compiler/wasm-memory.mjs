// ST-ROBOT runtime adaptation: cap the memory of an otherwise unchanged,
// checksum-verified WebAssembly compiler. Original vendor bytes stay intact.
const HEADER = [0, 97, 115, 109, 1, 0, 0, 0];
const unsupported = message => new Error('WASM_MEMORY_UNSUPPORTED: ' + message);

function u32(bytes, state, end) {
  let value = 0;
  for (let index = 0; index < 5; index++) {
    if (state.offset >= end) throw unsupported('truncated unsigned integer');
    const byte = bytes[state.offset++];
    if (index === 4 && (byte & 0xf0)) throw unsupported('unsigned integer exceeds 32 bits');
    value += (byte & 0x7f) * 2 ** (index * 7);
    if (!(byte & 0x80)) return value;
  }
  throw unsupported('invalid unsigned integer');
}

function skipName(bytes, state, end) {
  const length = u32(bytes, state, end);
  if (length > end - state.offset) throw unsupported('truncated import name');
  state.offset += length;
}

/**
 * Lower one defined, bounded, unshared wasm32 memory without changing offsets.
 * Padded unsigned LEB128 is valid WebAssembly; keeping the original field width
 * also preserves every later code/custom-section byte offset. Function imports
 * are supported; other import shapes are deliberately rejected for these tools.
 */
export function capWasmMemory(bytes, maxPages) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('WebAssembly bytes must be a Uint8Array');
  if (!Number.isSafeInteger(maxPages) || maxPages < 1 || maxPages > 65536)
    throw new RangeError('WebAssembly memory limit must be 1–65536 whole 64 KiB pages');
  if (bytes.length < HEADER.length || HEADER.some((byte, index) => bytes[index] !== byte))
    throw unsupported('expected a version-one WebAssembly module');

  const state = {offset: HEADER.length};
  let memory;
  while (state.offset < bytes.length) {
    const kind = bytes[state.offset++];
    const size = u32(bytes, state, bytes.length);
    if (size > bytes.length - state.offset) throw unsupported('section exceeds module bounds');
    const end = state.offset + size;
    if (kind === 2) {
      const imports = u32(bytes, state, end);
      for (let index = 0; index < imports; index++) {
        skipName(bytes, state, end); skipName(bytes, state, end);
        if (state.offset >= end) throw unsupported('missing import kind');
        const importKind = bytes[state.offset++];
        if (importKind === 2) throw unsupported('imported memory is not supported');
        if (importKind !== 0) throw unsupported('only function imports are supported');
        u32(bytes, state, end);
      }
      if (state.offset !== end) throw unsupported('unexpected import section bytes');
    } else if (kind === 5) {
      if (memory) throw unsupported('multiple memory sections');
      if (u32(bytes, state, end) !== 1) throw unsupported('exactly one defined memory is required');
      if (u32(bytes, state, end) !== 1) throw unsupported('memory must have a maximum and be unshared wasm32');
      const minimum = u32(bytes, state, end);
      const offset = state.offset;
      const maximum = u32(bytes, state, end);
      const width = state.offset - offset;
      if (state.offset !== end || minimum > maximum || maximum > 65536)
        throw unsupported('invalid memory limits');
      if (maxPages < minimum || maxPages > maximum)
        throw new RangeError('Requested memory cap must be between the original minimum and maximum');
      memory = {offset, width};
    }
    state.offset = end;
  }
  if (!memory) throw unsupported('defined memory section is missing');
  if (!WebAssembly.validate(bytes)) throw unsupported('original module does not validate');

  const capped = Uint8Array.from(bytes);
  let remaining = maxPages;
  for (let index = 0; index < memory.width; index++) {
    capped[memory.offset + index] = (remaining & 0x7f) | (index < memory.width - 1 ? 0x80 : 0);
    remaining = Math.floor(remaining / 128);
  }
  if (remaining || !WebAssembly.validate(capped)) throw unsupported('capped module does not validate');
  return capped;
}
