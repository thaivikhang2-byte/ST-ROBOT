FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb

# Exact signed Debian package versions; no Arduino download service or paid API.
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc-avr=1:5.4.0+Atmel3.6.2-3 \
    avr-libc=1:2.0.0+Atmel3.6.2-3 \
    binutils-avr=2.26.20160125+Atmel3.6.2-4 \
    arduino-core-avr=1.8.7+dfsg-1~deb12u1 \
    arduino-builder=1.3.25-4+b3 \
    arduino-ctags=5.8-arduino11-2 \
    util-linux coreutils && rm -rf /var/lib/apt/lists/*

COPY scripts/build-sandbox.sh /opt/build-sandbox.sh
RUN /bin/sh /opt/build-sandbox.sh
COPY scripts/start-compiler.sh /opt/start-compiler.sh
WORKDIR /app
COPY package.json compile.mjs server.mjs ./
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
# Parent provisions /dev/null, then needs chroot/setuid; compilation runs as nobody with no
# parent environment, /proc, application files, credentials or shared job cache.
ENTRYPOINT ["/bin/sh", "/opt/start-compiler.sh"]
CMD ["node", "server.mjs"]
