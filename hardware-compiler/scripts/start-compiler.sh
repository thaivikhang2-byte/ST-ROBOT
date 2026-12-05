#!/bin/sh
set -eu

# Device creation belongs to the runtime, not the restricted image builder.
# Never substitute a regular file: compiler subprocesses require null semantics.
if [ -L /sandbox/dev/null ]; then
    echo 'HARDWARE_SANDBOX_UNAVAILABLE: /sandbox/dev/null must not be a symlink.' >&2
    exit 1
fi
if [ ! -e /sandbox/dev/null ]; then
    if ! mknod /sandbox/dev/null c 1 3; then
        echo 'HARDWARE_SANDBOX_UNAVAILABLE: cannot create real /dev/null; runtime needs CAP_MKNOD.' >&2
        exit 1
    fi
fi
if [ ! -c /sandbox/dev/null ] || [ "$(stat -c '%t:%T' /sandbox/dev/null)" != '1:3' ]; then
    echo 'HARDWARE_SANDBOX_UNAVAILABLE: /sandbox/dev/null is not the null character device.' >&2
    exit 1
fi
chmod 666 /sandbox/dev/null

# Check the isolation and the installed tools as the same unprivileged identity
# used for compilation. Fail before opening HTTP if the runtime cannot isolate.
if ! /usr/bin/prlimit --as=2147483648 --cpu=4 --fsize=16777216 --nproc=32 -- \
    /usr/sbin/chroot --userspec=65534:65534 /sandbox \
    /usr/bin/env -i PATH=/usr/bin:/bin LANG=C.UTF-8 GOMAXPROCS=2 GOMEMLIMIT=96MiB \
    /bin/sh -eu -c '
        test "$(id -u)" = 65534
        test "$(id -g)" = 65534
        test -c /dev/null
        test -z "$(cat /dev/null)"
        printf "null-device-check" > /dev/null
        test -z "$(cat /dev/null)"
        /usr/bin/avr-g++ --version > /dev/null
        /usr/bin/arduino-builder -version > /dev/null
    '; then
    echo 'HARDWARE_SANDBOX_UNAVAILABLE: chroot, unprivileged identity or toolchain preflight failed.' >&2
    exit 1
fi

exec "$@"
