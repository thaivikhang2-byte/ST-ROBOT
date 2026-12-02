# Arduino Uno course firmware

These are real AVR application HEX files, compiled from the exact Arduino course
and five-project path source programs. They are not a compiler emulator and are
never selected for modified source. The browser must match the UTF-8 source
SHA-256, verify the HEX file SHA-256, validate Intel HEX records and target
ATmega328P, then perform the serial bootloader protocol and readback verification.
The target is shared by standard Uno R1/R2/R3 and compatible ATmega328P, 16 MHz
boards with the Uno Optiboot bootloader. Printed board revision and USB bridge
branding are not firmware identity checks. The internal `arduino-uno-r3` ID
remains stable so existing files and account records keep working. Uno R4 and
replacement chips with different signatures need separate compilation/upload
targets and are not supported by these images.

`manifest.json` maps exact source hashes to firmware. `provenance.json` records
the immutable local compiler image ID and compiler source/Dockerfile hashes.
All binaries are application flash only (maximum 32,256 bytes); no bootloader,
EEPROM or fuses are modified.

Reproduce from the repository root with Docker available:

```sh
docker build -t strobot-hardware-compiler:test hardware-compiler
node scripts/build-uno-firmware.mjs
node scripts/build-uno-firmware.mjs --check
```

The builder uses a pinned Node/Debian image and exact signed Debian package
versions: AVR-GCC 5.4.0, AVR libc 2.0.0, ArduinoCore-avr 1.8.7, Arduino Builder
1.3.25 and Arduino ctags 5.8. The original package copyright and license texts
remain in the compiler image under `/usr/share/doc`; the Arduino AVR core is
LGPL-2.1-or-later and AVR libc has its own permissive notices. See
`hardware-compiler/README.md` for toolchain provenance and deployment.
The adjacent `*-copyright.txt` files preserve the Debian package notices, and
the referenced GNU license texts are included here. Exact corresponding source
packages are available at <https://sources.debian.org/src/arduino-core-avr/1.8.7%2Bdfsg-1~deb12u1/>
and <https://sources.debian.org/src/avr-libc/1%3A2.0.0%2BAtmel3.6.2-3/>.
The course source plus the pinned worker and rebuild script reproduce these
application images without a proprietary build service.

Edited or other programs need the authenticated compiler worker. Existing course
samples can use these assets without that worker. Compiling and checking these
bytes does not prove a successful physical USB upload; the real board must still
be connected and verified by the uploader.
