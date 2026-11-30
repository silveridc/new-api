#!/usr/bin/env bash
# 分别构建两套根路径 / 前端：web/classic/dist 与 web/default/dist，供 go:embed 使用。
# 用法：仓库根目录执行 ./build-both-frontends.sh，然后 go build 即可嵌入两套界面。
# 两个工程独立输出，不清空、合并或使用旧 web/dist。
set -e
cd "$(dirname "$0")"

export DISABLE_ESLINT_PLUGIN=true
VITE_REACT_APP_VERSION="$(<VERSION)"
export VITE_REACT_APP_VERSION

bash ./build-classic.sh

cd web/default
if command -v bun >/dev/null 2>&1; then
  bun run build
else
  npm run build
fi

echo "双前端已分别构建到 web/classic/dist 与 web/default/dist（均为根路径 /），接下来 go build 即可。"
