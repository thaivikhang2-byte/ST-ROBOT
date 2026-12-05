FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb

# Pinned, checksummed WebAssembly tools run in isolated virtual filesystems.
# No native compiler, chroot, uid changes, device creation or build downloads.
WORKDIR /app
COPY package.json *.mjs ./
COPY vendor ./vendor
COPY scripts/verify-toolchain.mjs ./scripts/verify-toolchain.mjs
RUN chmod -R a+rX /app
USER node
RUN node scripts/verify-toolchain.mjs
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
CMD ["node", "server.mjs"]
