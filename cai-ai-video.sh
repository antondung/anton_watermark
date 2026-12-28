#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PYTHONUTF8=1
if [ ! -x .video-ai/bin/python ]; then
  python3.11 -m venv .video-ai
fi
.video-ai/bin/python -m pip install --disable-pip-version-check --only-binary=:all: -r video-ai/requirements.txt
.video-ai/bin/python video-ai/install.py
