#!/usr/bin/env bash
# 独立构建经典前端到 web/classic/dist，按站点根路径 / 运行，供 go:embed 使用。
# 用法：在仓库根目录执行 ./build-classic.sh；完整双前端二进制请先运行 ./build-both-frontends.sh。
# 不清空或覆盖另一套前端产物，也不再使用旧 web/dist。
set -e
cd "$(dirname "$0")"

export DISABLE_ESLINT_PLUGIN=true
VITE_REACT_APP_VERSION="$(<VERSION)"
export VITE_REACT_APP_VERSION

cd web/classic
if command -v bun >/dev/null 2>&1; then
  bun run build
else
  npm run build
fi

echo "经典前端已构建到 web/classic/dist（根路径 /）。"
