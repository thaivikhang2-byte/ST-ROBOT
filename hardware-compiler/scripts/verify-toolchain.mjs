import {loadWasmAssets} from '../wasm-assets.mjs';
const assets = await loadWasmAssets();
console.log(`Verified AVR WebAssembly ${assets.manifest.toolchain}, Arduino core ${assets.manifest.core}, ${assets.files.length} virtual files`);
