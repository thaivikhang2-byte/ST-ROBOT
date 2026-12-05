# Arduino Uno compiler worker

Vietnamese setup and learner instructions: [Nạp USB](../docs/usb-hardware.md).

This is a real, separate AVR compiler service. It does not call Wokwi, an AI
provider, or the ST-Robot login/database process. It builds Arduino C/C++ with
Arduino Builder's actual sketch preprocessing and returns an Intel HEX image
for **Arduino Uno / ATmega328P at 16 MHz**. Standard Uno R1/R2/R3 and compatible
boards with that chip, clock and Uno Optiboot use this same target. The internal
`arduino-uno-r3` target ID is retained for saved records and existing firmware;
it does not require an R3 marking on the physical board. Nano, Mega and Uno R4 require different targets
and are refused by this version.

## Run and connect

Build this directory with Docker:

```sh
docker build -t strobot-hardware-compiler:1 hardware-compiler
```

Deploy a separate Docker web service with root directory `hardware-compiler`
and its `Dockerfile`. Configure a private, random `HARDWARE_COMPILER_SECRET` of
at least 32 characters and the host's `PORT` (default `8080`). The compiler image
contains no secret values. Image builds do not create device nodes, so restricted
builders do not need `CAP_MKNOD`. At startup the entrypoint provisions the real
null character device, verifies its discard/EOF behavior and runs the tools in
the unprivileged chroot before starting HTTP. Linux runtime must allow device
creation (`CAP_MKNOD`), `chroot`, changing to UID/GID 65534 and owning temporary
job directories. These are ordinary Linux
container capabilities; no Docker daemon/socket or privileged container is
needed. A runtime that forbids these operations exits with
`HARDWARE_SANDBOX_UNAVAILABLE`; it never uses a fake null file or runs compilation
outside the sandbox. Runtime support still needs verification on the host.

On the existing backend set:

- `HARDWARE_COMPILER_URL`: this worker's HTTPS base URL.
- `HARDWARE_COMPILER_SECRET`: the same private value, sent server-to-server only.

Use **GET `/health`** as the health route. Browser clients should use the
authenticated backend gateway, not the worker URL or secret. There are no CORS
credentials or anonymous compilation routes. Course programs also have genuine
prebuilt firmware under `frontend/src/vendor/hardware/uno`; edited code requires
this service. See `scripts/build-uno-firmware.mjs` for release-time generation.

The default image entrypoint must be retained. `/health` also rejects a missing,
regular-file or symlinked sandbox `/dev/null` instead of advertising a broken
compiler as ready.

## Contract

`POST /compile` requires `Authorization: Bearer <private worker secret>` and
`Content-Type: application/json`:

```json
{"board":"arduino-uno-r3","source":"void setup(){}\nvoid loop(){}\n"}
```

Success returns `{board, hex, sourceHash, diagnostics, flashBytes, addressedBytes,
compiler}`. `sourceHash` is SHA-256 of the exact submitted UTF-8 source. Each
diagnostic has `{line?,column?,severity,message}`. Errors use `{code,message,
diagnostics}`. Statuses: 400 unsupported input/target/library, 401 authentication,
413 oversized body, 415 content type, 422 compilation failure/timeout, 503 busy
or unavailable. At most one compilation runs at a time; there is no hidden
unbounded queue. A caller can retry explicitly after a busy response.

Source is limited to 32 KiB. Standard Arduino APIs work, including automatic
function prototypes, Serial, `pulseIn`, math, EEPROM, Wire, SPI and SoftwareSerial.
The include allowlist is declared in `compile.mjs`. Additional third-party
libraries need deliberate installation and allowlisting; uploading arbitrary
libraries, build scripts, compiler flags and files is not supported.

## Isolation and provenance

- The Docker base image is pinned by immutable SHA-256. Compiler/core/builder
  package versions are pinned from signed Debian Bookworm repositories. Debian
  verifies repository/package digests during installation.
- Actual versions: AVR-GCC 5.4.0, AVR libc 2.0.0, binutils AVR 2.26,
  ArduinoCore-avr 1.8.7, Arduino Builder 1.3.25, Arduino ctags 5.8.
- Original copyright/license notices remain at `/usr/share/doc/<package>/copyright`
  and the copied toolchain's corresponding locations. Image records
  `/app-compiler-packages.txt` and `/app-compiler-checksums.txt` list installed
  versions and key artifact SHA-256 values. Source packages are available from
  Debian: <https://sources.debian.org/src/arduino-core-avr/>,
  <https://sources.debian.org/src/arduino-builder/>, and
  <https://sources.debian.org/src/avr-libc/>.
- Each job is a random directory, runs as nobody in a chroot that contains the
  compiler, core and current job, and has no `/proc`, application directory,
  parent environment, database keys or AI keys. Setuid/setgid bits are stripped.
- Preprocessor includes must be explicit supported headers; filesystem include
  paths, macro include indirection, alternative include directives, inline
  assembler and token pasting are refused. OS isolation remains the boundary;
  source pattern checking is not treated as a sandbox by itself.
- Individual GCC tools have 256 MiB address-space, 10 s CPU, 16 MiB output-file
  limits. Builder virtual address space is bounded separately because Go needs
  a larger reservation. Each whole job is killed after 20 s. Disconnecting a
  request kills its process group, and temporary source/output are removed.
- Only application flash up to 32,256 bytes is returned. HEX checksums, EOF,
  overlaps, reset address and address ranges are checked. No bootloader, fuse or
  EEPROM writes are generated by this route.

Real tests passed with the compiler container restricted to **384 MiB, one CPU,
64 PIDs and no network**. Provision at least that memory; 512 MiB leaves more
service overhead. Cold/complex compilations still take time, so this workload is
kept separate from account login. Host-level container memory/CPU limits remain
recommended in addition to per-process limits.

## Verification

`npm test` in this directory checks source/hash validation, alternate preprocessing
forms, Intel HEX integrity, sanitized diagnostics, authentication, request limits
and UTF-8 split across HTTP chunks. It opens only an owned loopback HTTP server
and closes it afterward.

Run `test/real-compile.mjs` inside the built compiler image by piping the file to
`node --input-type=module`. Tests actually compile Blink, a sketch with a later
function definition, HC-SR04/Serial and Wire; check syntax line errors; verify
parent application files and `/proc` are absent inside the unprivileged chroot;
and check timeout, concurrency rejection and deletion of every job directory.
Use a disposable, networkless container and remove it even on test failure.
These checks validate firmware generation, not physical USB transfer or kit
wiring. The browser uploader still must verify the real connected target.

After building `strobot-hardware-compiler:test`, run
`node tests/hardware-compiler-portability.mjs` from the repository root. This
reproduces denied build-time `mknod`, checks the runtime device, and proves that
missing runtime `MKNOD` or `SYS_CHROOT` prevents the application from starting.
