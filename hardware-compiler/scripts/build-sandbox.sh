#!/bin/sh
set -eu
mkdir -p /sandbox/usr /sandbox/etc /sandbox/tmp /sandbox/dev /sandbox/opt/limits
tar -C /usr --exclude='./local' -cf - . | tar -C /sandbox/usr -xf -
for name in bin lib lib64 sbin; do
    if [ -e "/$name" ]; then ln -s "usr/$name" "/sandbox/$name"; fi
done
cp /etc/ld.so.cache /sandbox/etc/ld.so.cache
printf 'nobody:x:65534:65534:nobody:/tmp:/bin/false\n' > /sandbox/etc/passwd
printf 'nogroup:x:65534:\n' > /sandbox/etc/group
printf 'passwd: files\ngroup: files\n' > /sandbox/etc/nsswitch.conf
# Build hosts such as Render do not permit creating device nodes. The worker
# entrypoint provisions and checks the real /dev/null at runtime, before serving.
# Strip setuid/setgid bits from every copied tool.
find /sandbox -type f -perm /6000 -exec chmod a-s {} +
for tool in gcc g++ ar gcc-ar objcopy size; do
    cat > "/sandbox/opt/limits/avr-$tool" <<EOF
#!/bin/sh
exec /usr/bin/prlimit --as=268435456 --cpu=10 --fsize=16777216 --nproc=32 -- /usr/bin/avr-$tool "\$@"
EOF
    chmod 555 "/sandbox/opt/limits/avr-$tool"
done
chmod 755 /sandbox/tmp
dpkg-query -W -f='${Package} ${Version}\n' gcc-avr avr-libc binutils-avr arduino-core-avr arduino-builder arduino-ctags > /app-compiler-packages.txt
sha256sum /usr/bin/avr-g++ /usr/bin/arduino-builder /usr/share/arduino/hardware/arduino/avr/platform.txt > /app-compiler-checksums.txt
