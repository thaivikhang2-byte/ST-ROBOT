# Arduino Uno compiler service

Vietnamese setup and learner instructions: [Nạp USB](../docs/usb-hardware.md).

This service compiles Arduino C/C++ into Intel HEX for **Arduino Uno / ATmega328P,
16 MHz**. It uses GCC 7.3.0 and Arduino AVR core 1.8.8 compiled to WebAssembly.
It does not call Wokwi, an AI provider or the account database. Standard Uno
R1/R2/R3 and compatible boards with that chip, clock and Uno Optiboot share this
target. Uno R4, Nano, Mega and ESP need different targets.

## Deploy and connect

Build `hardware-compiler/Dockerfile` with `hardware-compiler` as its context.
The image needs Node 22 and the bundled assets only. It builds without network
access, native compiler packages, device creation, chroot or UID changes. It
runs as UID 1000 and also works with every Linux capability dropped and
`no-new-privileges` enabled. These settings address Render's denied `mknod`
during both builds and startup; no fake `/dev/null` file is used.

Set a random `HARDWARE_COMPILER_SECRET` of at least 32 characters on this service.
The host supplies `PORT`, default 8080. On the existing account backend set:

- `HARDWARE_COMPILER_URL`: the compiler's HTTPS base URL.
- `HARDWARE_COMPILER_SECRET`: the same private value, used server-to-server.

Use `/health` as the health-check route. Startup verifies the bundled checksums
and actually compiles a small Uno sketch before listening. The health response
includes `sandbox: webassembly-memfs`. Corrupt assets prevent startup. Browser
clients use the authenticated backend gateway; they never receive the secret.
The normal learner flow is paste source, prepare, select USB and flash, without
importing or downloading HEX files.

## Contract and supported code

`POST /compile` requires bearer authentication and JSON `{board, source}`.
The only accepted board ID is `arduino-uno-r3`, retained for saved-work
compatibility; it does not require an R3 marking. The UTF-8 source limit is 32 KiB.
Success returns `{board, hex, sourceHash, diagnostics, flashBytes, addressedBytes,
compiler}`. The hash covers the original source. Each diagnostic has a severity,
message and optional line/column. Failed requests do not return usable firmware.

Standard Arduino APIs include Serial, GPIO, timing, `pulseIn`, math, EEPROM,
Wire, SPI and SoftwareSerial. The include allowlist is in `compile.mjs`.
Although the upstream bundle contains other libraries, they are not advertised
or automatically enabled by this service. Additional libraries require explicit
review, allowlisting and real compilation checks.

The JavaScript sketch preprocessor adds Arduino.h and ordinary forward function
declarations while retaining source-line mapping. It leaves advanced C++
constructs untouched rather than guessing a declaration. Templates, namespaces,
conditional/default-argument definitions and complex declaration dependencies
may require explicit C++ prototypes. This is narrower than Arduino Builder's
full sketch-preprocessing behavior.

At most one compilation runs at once. A caller receives a busy response for
concurrent work; there is no hidden unbounded queue or automatic compile retry.
The existing account gateway enforces identity, per-user rate limits, readiness
waits and matching source/board checks before returning firmware.

## Isolation and limits

- Each compiler, assembler, linker and objcopy invocation gets a short-lived
  Node process with an empty environment and its own Emscripten MEMFS. The
  untrusted C++ is processed inside WebAssembly. Only fixed, pinned tool modules
  are loaded; no NODEFS mount, native compiler execution, user script, arbitrary
  build flag, host filesystem or network bridge is exposed to source code.
- Files passed to a stage contain the pinned headers/libraries and its current
  input only. Server files, credentials, real process environment and earlier
  jobs are absent from MEMFS. The virtual null device has proper discard/EOF
  semantics and does not require an OS device node.
- Original release files retain their published SHA-256 values. At load time,
  validated WASM memory limits are lowered in memory to 192 MiB for C++ and
  64 MiB for the other tools. The original assets remain unchanged. Each stage
  also has a 96 MiB JavaScript heap, 16 MiB virtual-file limit, 48 MiB cumulative
  MEMFS allocation budget and 64 KiB captured diagnostic limit.
- One job has a 20-second deadline. Cancellation or timeout kills the current
  stage, and the parent waits for it to exit before another stage starts. Each
  stage process is discarded, releasing compiler/JIT/file memory between tools.
- Link settings use Uno SRAM origin 0x800100, 2048 bytes SRAM, 1024 bytes EEPROM
  and at most 32256 bytes application flash. HEX checksums, address ranges,
  reset address, EOF and overlaps are validated; bootloader/fuse writes are not
  generated. Source-pattern checks are an additional input policy, not the VM
  isolation boundary.

Provision at least 384 MiB; 512 MiB leaves additional service overhead. Host
memory/CPU limits remain useful alongside these per-stage limits. Free services
can sleep; the account gateway waits for readiness after an explicit preparation
request instead of running idle keepalive pings.

## Provenance and verification

The compiler release, its exact recipe commit, original checksums, license texts
and corresponding-source archive links are in
[`vendor/avr-wasm-v1/NOTICE.md`](vendor/avr-wasm-v1/NOTICE.md) and
[`SOURCES.md`](vendor/avr-wasm-v1/SOURCES.md). The Docker base is pinned by digest.
No runtime provider or download service is involved in compiling a learner's code.

Run `node --test hardware-compiler/test/*.test.mjs` from the repository root.
The container suite `test/real-compile.mjs` compiles Blink, forward functions,
HC-SR04/Serial and Wire; checks diagnostics, VM filesystem separation, timeout,
cancellation and concurrency recovery. `tests/hardware-compiler-portability.mjs`
runs with all capabilities dropped, no-new-privileges and UID 1000; it also
checks virtual-device semantics and rejected startup for corrupted assets.
`tests/hardware-compiler-pipeline.mjs` exercises the frontend controller and
account gateway against the actual service without a HEX import workaround.
These tests use owned, bounded fixtures and do not flash a physical board.
