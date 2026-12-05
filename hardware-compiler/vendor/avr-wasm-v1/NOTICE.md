# AVR WebAssembly compiler notices

This folder contains the original release assets of
[startabit/avr-gcc-wasm, release v1](https://github.com/startabit/avr-gcc-wasm/releases/tag/v1),
whose packaging source is commit
`6972a73787bb4ecc5a929c1546d3c672ab03f489`.
The upstream release asset checksums are preserved in `SHA256SUMS`.
The original `README.md`, generated JavaScript, compressed WebAssembly, sysroot,
manifest and `COPYING` are retained without byte changes.

The build recipe credits
[ajeetjain94608/avr-toolchain-wasm](https://github.com/ajeetjain94608/avr-toolchain-wasm).
The original copyright notices in the headers, source archives and license
texts remain applicable. Names of the upstream authors do not imply endorsement
of ST-ROBOT.

| Component | Bundled version | License text |
|---|---|---|
| GNU GCC, with Arduino's Atmel patches | 7.3.0 | GNU GPLv3, [COPYING](COPYING) |
| GNU binutils: assembler, linker, objcopy | 2.42 | GNU GPLv3, [COPYING](COPYING) |
| GMP, MPFR, MPC linked into the compiler | 6.2.1, 4.1.0, 1.2.1 | [GNU LGPLv3](LICENSE.LGPL-3.0), with any alternatives stated in the respective source files |
| libgcc and applicable GCC headers | Arduino avr-gcc 7.3.0-atmel3.6.1-arduino7 | GPLv3 with the [GCC Runtime Library Exception 3.1](LICENSE.GCC-RUNTIME-3.1) |
| AVR-LibC | 2.0.0 from Arduino's toolchain | [Modified BSD notice](LICENSE.AVR-LIBC) and the individual source notices |
| Arduino AVR core; Wire, SPI, SoftwareSerial, EEPROM; Servo | 1.8.8; Servo 1.3.0 | [GNU LGPLv2.1](LICENSE.LGPL-2.1), subject to individual source notices |
| Adafruit NeoPixel | 1.15.5 | [GNU LGPLv3](LICENSE.LGPL-3.0) or later, as stated by the library |
| HCSR04 by Martin Šošić | 2.0.0 | [MIT](LICENSE.HCSR04) |
| Emscripten-generated JavaScript and runtime code | 4.0.10 | [MIT / University of Illinois-NCSA notices](LICENSE.EMSCRIPTEN) |
| musl runtime used by Emscripten | As bundled with Emscripten 4.0.10 | [MIT and bundled notices](LICENSE.MUSL) |
| zlib linked by the Emscripten `USE_ZLIB` port | 1.3.1 | [zlib license](LICENSE.ZLIB) |

## ST-ROBOT runtime adjustment

On 2026-12-05, ST-ROBOT added
[`wasm-memory.mjs`](../../wasm-memory.mjs) to limit the maximum linear memory of
a decompressed WebAssembly copy before instantiation. This is an ST-ROBOT
runtime adjustment, not an upstream release change. The vendored compressed
assets and their upstream checksums remain unchanged. The adjustment's source
and tests are distributed in this repository.

## Source and compiler output

[SOURCES.md](SOURCES.md) provides direct access to the corresponding upstream
source archives, patches, build scripts and checksums. Keep these notices and
source-access directions with copies of the bundled tools.

Using GCC does not by itself put a student's source code under the GPL. The
Runtime Library Exception applies only where its stated conditions are met.
Firmware that links Arduino or other libraries retains the applicable terms
of those components when that firmware is distributed. These notices do not
replace the individual component licenses or relicense unrelated ST-ROBOT code.
