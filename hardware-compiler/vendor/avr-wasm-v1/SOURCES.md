# Corresponding source for the bundled AVR compiler

The object-code assets in this folder come from
[startabit/avr-gcc-wasm v1](https://github.com/startabit/avr-gcc-wasm/releases/tag/v1).
Its exact packaging revision is
[`6972a73787bb4ecc5a929c1546d3c672ab03f489`](https://github.com/startabit/avr-gcc-wasm/tree/6972a73787bb4ecc5a929c1546d3c672ab03f489).

The following source and build materials are downloadable without an additional
charge. They are provided alongside the access directions for these binaries,
including for GPLv3 section 6(d). A redistributor remains responsible for keeping
the corresponding source accessible while conveying these binaries. If an
upstream link stops working, retain and provide an equivalent verified mirror;
an unavailable URL alone does not fulfill that obligation.

## Build recipe and release integrity

- [Complete packaging source at the pinned commit](https://github.com/startabit/avr-gcc-wasm/archive/6972a73787bb4ecc5a929c1546d3c672ab03f489.tar.gz).
- [Compiler build script](https://github.com/startabit/avr-gcc-wasm/blob/6972a73787bb4ecc5a929c1546d3c672ab03f489/scripts/build.sh).
- [Sysroot and Arduino library build script](https://github.com/startabit/avr-gcc-wasm/blob/6972a73787bb4ecc5a929c1546d3c672ab03f489/scripts/sysroot.py).
- [Original CI/build instructions](https://github.com/startabit/avr-gcc-wasm/blob/6972a73787bb4ecc5a929c1546d3c672ab03f489/.github/workflows/build.yml).
- [Source archive checksums](https://github.com/startabit/avr-gcc-wasm/blob/6972a73787bb4ecc5a929c1546d3c672ab03f489/scripts/SHA256SUMS), also preserved as [SOURCE-CHECKSUMS.sha256](SOURCE-CHECKSUMS.sha256).
- [Release asset checksums](https://github.com/startabit/avr-gcc-wasm/releases/download/v1/SHA256SUMS), preserved as `SHA256SUMS` in this folder.

The recipe builds with Emscripten 4.0.10, GNU sources and Arduino's GCC patch.
It uses native Arduino avr-gcc to precompile the AVR core and libraries without
LTO. The upstream workflow lists the required ordinary build tools. It produces
`cc1plus`, `as`, `ld`, `objcopy` and the sysroot consumed by the tools.

## GNU sources and Arduino patch

| Material | Direct source download |
|---|---|
| GCC 7.3.0 | [gcc-7.3.0.tar.xz](https://github.com/startabit/avr-gcc-wasm/releases/download/v1/gcc-7.3.0.tar.xz) |
| binutils 2.42 | [binutils-2.42.tar.xz](https://github.com/startabit/avr-gcc-wasm/releases/download/v1/binutils-2.42.tar.xz) |
| GMP 6.2.1 | [gmp-6.2.1.tar.xz](https://github.com/startabit/avr-gcc-wasm/releases/download/v1/gmp-6.2.1.tar.xz) |
| MPFR 4.1.0 | [mpfr-4.1.0.tar.xz](https://github.com/startabit/avr-gcc-wasm/releases/download/v1/mpfr-4.1.0.tar.xz) |
| MPC 1.2.1 | [mpc-1.2.1.tar.gz](https://github.com/startabit/avr-gcc-wasm/releases/download/v1/mpc-1.2.1.tar.gz) |
| Arduino Atmel GCC patch | [atmel-patches-gcc.7.3.0-arduino2.patch](https://github.com/startabit/avr-gcc-wasm/releases/download/v1/atmel-patches-gcc.7.3.0-arduino2.patch) |

## AVR sysroot, Arduino core and libraries

| Material | Direct source or provenance |
|---|---|
| Arduino AVR core 1.8.8, including Wire, SPI, SoftwareSerial and EEPROM | [avr-1.8.8.tar.bz2](https://github.com/startabit/avr-gcc-wasm/releases/download/v1/avr-1.8.8.tar.bz2) |
| Servo 1.3.0 | [Servo-1.3.0.tar.gz](https://github.com/startabit/avr-gcc-wasm/releases/download/v1/Servo-1.3.0.tar.gz) |
| Adafruit NeoPixel 1.15.5 | [Adafruit_NeoPixel-1.15.5.tar.gz](https://github.com/startabit/avr-gcc-wasm/releases/download/v1/Adafruit_NeoPixel-1.15.5.tar.gz) |
| HCSR04 2.0.0 | [arduino-lib-hc-sr04-2.0.0.tar.gz](https://github.com/startabit/avr-gcc-wasm/releases/download/v1/arduino-lib-hc-sr04-2.0.0.tar.gz) |
| Native Arduino avr-gcc used to build the sysroot | [Original binary build dependency](https://github.com/startabit/avr-gcc-wasm/releases/download/v1/avr-gcc-7.3.0-atmel3.6.1-arduino7-x86_64-pc-linux-gnu.tar.bz2); this binary dependency is not a substitute for its source |
| Native Arduino toolchain source, scripts and patches | [arduino/toolchain-avr at commit `368b87a73e3677071fa44f2182c1ea4cc6a90557`](https://github.com/arduino/toolchain-avr/tree/368b87a73e3677071fa44f2182c1ea4cc6a90557), corresponding to tag `7.3.0-atmel3.6.1-arduino7`; [source archive](https://github.com/arduino/toolchain-avr/archive/368b87a73e3677071fa44f2182c1ea4cc6a90557.tar.gz) |
| AVR-LibC 2.0.0 upstream sources | [Source at commit `8c0baff524181d8a8a57889b352d2d326a1a08bb`](https://github.com/avrdudes/avr-libc/tree/8c0baff524181d8a8a57889b352d2d326a1a08bb); use the Arduino toolchain recipe above for its distributed build and patches |

The sysroot archive retains the upstream notices in included headers. The full
source archives retain the component-specific copyright and license files.

## Emscripten runtime and zlib

Emscripten 4.0.10 is pinned to commit
[`b7dc6e5747465580df5984e723b9d1f10d8e804b`](https://github.com/emscripten-core/emscripten/tree/b7dc6e5747465580df5984e723b9d1f10d8e804b).
Its [complete source archive](https://github.com/emscripten-core/emscripten/archive/b7dc6e5747465580df5984e723b9d1f10d8e804b.tar.gz)
includes the generated-glue runtime sources, bundled musl sources/notices and
the zlib port recipe and configuration override used by `-sUSE_ZLIB=1`.

The [zlib port definition](https://github.com/emscripten-core/emscripten/blob/b7dc6e5747465580df5984e723b9d1f10d8e804b/tools/ports/zlib.py)
uses [zlib 1.3.1 sources](https://github.com/madler/zlib/archive/refs/tags/v1.3.1.tar.gz)
with SHA-512:

```text
8c9642495bafd6fad4ab9fb67f09b268c69ff9af0f4f20cf15dfc18852ff1f312bd8ca41de761b3f8d8e90e77d79f2ccacd3d4c5b19e475ecf09d021fdfe9088
```

The source of ST-ROBOT's in-memory maximum-memory adjustment is
[`../../wasm-memory.mjs`](../../wasm-memory.mjs), with its tests in
[`../../test/wasm-memory.test.mjs`](../../test/wasm-memory.test.mjs).
