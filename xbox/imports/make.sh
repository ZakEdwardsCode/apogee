#!/bin/sh
# Run before cargo build: turns the .def lists into link libraries.
cd "$(dirname "$0")" && for n in kernelbase ntdll ucrt; do x86_64-w64-mingw32-dlltool -d $n.def -l libxbox_$n.a; done
