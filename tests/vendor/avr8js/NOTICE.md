# AVR8js test dependency

This is a tests-only subset of **avr8js 0.21.1**, authored by Uri Shaked and
contributors and distributed under the MIT license in `LICENSE`. It is not loaded
by the product or compiler service. The six CommonJS modules are unmodified.

- Upstream: https://github.com/wokwi/avr8js
- Exact package: https://registry.npmjs.org/avr8js/-/avr8js-0.21.1.tgz
- Package SHA-512 SRI: `sha512-lS1vPaB0gB2GXoPrHFQOUG/5CRORjvnmjbs8SiPZdJpt4HkV0+v6HnNeXxo/X9lPqumqphls2Qyql8zsw9rBaw==`
- Original paths: `dist/cjs/cpu/{cpu,instruction,interrupt}.js` and
  `dist/cjs/peripherals/{gpio,timer,usart}.js`.

The adjacent `package.json` only declares CommonJS module interpretation for
Node. `SHA256SUMS` records the original source modules and license.
