#!/bin/sh
# Builds apogee.exe on Linux the way Xbox apps are normally built, with Microsoft's own libraries.
# Needs: rustup nightly + rust-src, lld, llvm, and the SDK: xwin --accept-license --arch x86_64 --sdk-version 10.0.22621 splat --output <sdk>
# Usage: SDK=<sdk> ./build.sh <target dir>
set -e; cd "$(dirname "$0")"; T=$1; mkdir -p "$T/xbox"
D=$(ls /usr/lib/llvm*/bin/llvm-dlltool | tail -1)
for n in kernelbase ntdll; do "$D" -m i386:x86-64 -d imports/$n.def -l "$T/xbox/$n.lib"; done
# the replacements must come first on the line, so they win over the SDK's own names
printf '#!/bin/sh\n[ "$1" = -flavor ] && shift 2\nexec lld-link "%s/xbox/kernelbase.lib" "%s/xbox/ntdll.lib" "$@" /ignore:4099\n' "$T" "$T" > "$T/xbox/link"; chmod +x "$T/xbox/link"
export CARGO_TARGET_X86_64_UWP_WINDOWS_MSVC_LINKER="$T/xbox/link" CARGO_TARGET_X86_64_UWP_WINDOWS_MSVC_LINKER_FLAVOR=lld-link
export CARGO_TARGET_X86_64_UWP_WINDOWS_MSVC_RUSTFLAGS="-Clinker-flavor=lld-link -Ctarget-feature=+crt-static -Clink-arg=/libpath:$SDK/crt/lib/x86_64 -Clink-arg=/libpath:$SDK/sdk/lib/um/x86_64 -Clink-arg=/libpath:$SDK/sdk/lib/ucrt/x86_64 -Clink-arg=/subsystem:windows,6.02"
touch src/main.rs # the replacements are not watched, so always link again
cargo +nightly build --release --target-dir "$T"
