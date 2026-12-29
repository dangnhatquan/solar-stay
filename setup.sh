#!/usr/bin/env bash
# Tạo .env (mật khẩu database ngẫu nhiên, mật khẩu admin do bạn gõ) rồi chạy hệ thống.
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -f .env ]; then
  ask() {
    local p
    while :; do
      read -rsp "Mật khẩu cho $1: " p; echo >&2
      if [ ${#p} -ge 8 ] && [[ "$p" != *[\'\,]* ]]; then printf %s "$p"; return; fi
      echo "Cần ít nhất 8 ký tự, không có dấu phẩy hoặc dấu nháy đơn." >&2
    done
  }
  a=$(ask quandn); b=$(ask manhpct)
  umask 077
  cat > .env <<EOF
WEB_PORT=8080
POSTGRES_PASSWORD=$(openssl rand -hex 20)
MINIO_USER=solar
MINIO_PASSWORD=$(openssl rand -hex 20)
CLEANING_MINUTES=60
SEED_ADMINS='quandn:$a,manhpct:$b'
EOF
  echo "Đã tạo .env"
fi
docker compose up -d --build
echo "Xong. Mở http://localhost:8080"
