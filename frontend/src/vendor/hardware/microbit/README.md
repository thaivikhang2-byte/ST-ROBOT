# micro:bit runtime and USB dependencies

These files support ST-Robot's own source/HEX/upload panel. They do not read an
embedded third-party editor and do not send source to an AI or a build server.

## Pinned sources

- Python Editor V3 **v3.1.17**, commit
  `29a4fa6efee2b078a33aa6650d58ee462ac52eee`:
  [official repository](https://github.com/microbit-foundation/python-editor-v3/tree/v3.1.17).
- `runtime/micropython-v1-1.1.1.hex` is an exact copy of
  `src/micropython/microbit-micropython-v1.hex` at that commit.
- `runtime/micropython-v2-2.1.2.hex` is an exact copy of
  `src/micropython/main/microbit-micropython-v2.hex` at that commit.
- The runtime versions match the editor's `src/micropython/micropython.ts`:
  [V1 release](https://github.com/bbcmicrobit/micropython/releases/tag/v1.1.1),
  [V2 release](https://github.com/microbit-foundation/micropython-microbit-v2/releases/tag/v2.1.2).
- `@microbit/microbit-fs` **0.11.0**, `@microbit/microbit-universal-hex`
  **0.3.1**, `@microbit/microbit-connection` **1.0.3**, and `nrf-intel-hex`
  **1.4.0** are bundled as local browser ESM. See the adjacent licenses and
  `manifest.json` for package versions and file hashes.

`bundle-entry.js.txt` is the bundle input. In an isolated temporary npm project,
install the pinned packages and esbuild **0.25.12**, copy the entry to
`bundle-entry.js`, and run:

```sh
esbuild bundle-entry.js --bundle --format=esm --platform=browser --target=es2020 --minify --legal-comments=eof --outfile=microbit-libs.js
```

Do not rebuild using a floating package version. Runtime hashes are pinned in
`MicrobitUploader.js` as well as in the manifest; both must be reviewed if
firmware is intentionally upgraded.

## Validation and flashing

`microbit-core.js` packages `main.py` through the official filesystem manager.
It validates Intel HEX records and rejects changes to the original runtime and
UICR outside the documented filesystem. The source is at most 20 KiB. HEX
imports are supported MicroPython images only, not arbitrary MakeCode or other
firmware. Packaging is not Python syntax checking or a proof that the program
will run successfully. Modern browsers do this work in `build-worker.js`.

The USB connection uses the official package's `USBDeviceWrapper`, transport,
CMSIS-DAP and SWD implementation. The ST-Robot stream follows the full-flash
vendor commands in that package's `usb/daplink.js` with bounded commands,
explicit abort/cleanup, and additional checks for invalid writes and early
end-of-file. It accepts the documented V1 erase-sector status quirk and
requires a successful flash-close acknowledgement before reporting completion.
Board version is confirmed by DAPLink's vendor unique ID **and** the target's
memory geometry before flash-open. Browser serial descriptors alone are not
accepted.

Success means `daplink-close-acknowledged`, not an independent application or
flash-readback test. No physical micro:bit was connected during automated
development tests. `tests/microbit-uploader.mjs` exercises the real packaged
filesystem and real vendored USB transport against a deterministic USB/DAP
host model, including complete byte delivery, board mismatch, failed writes,
failed close acknowledgement, early EOF, cancellation, timeout, runtime
integrity and ownership-cache invalidation.
