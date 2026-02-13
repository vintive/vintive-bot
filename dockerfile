# =============================================================================
# Vintive Bot - Multi-stage build for t3.small (2GB RAM)
# Node 20 + Playwright + 한글 폰트
# =============================================================================

# -----------------------------------------------------------------------------
# Stage 1: Builder (타입스크립트 빌드, devDependencies 포함)
# -----------------------------------------------------------------------------
FROM node:20-bookworm-slim AS builder

WORKDIR /app

# 패키지 파일만 먼저 복사 (캐시 효율)
COPY package*.json ./
RUN npm ci

# 소스 복사 및 빌드
COPY . .
RUN npx tsc

# -----------------------------------------------------------------------------
# Stage 2: Runtime (실행만, 최소 의존성)
# -----------------------------------------------------------------------------
# Playwright 공식 이미지: Chromium + Ubuntu 의존성 포함
FROM mcr.microsoft.com/playwright:v1.41.2-jammy

# 한글 폰트 (나눔) 설치
RUN apt-get update && apt-get install -y --no-install-recommends \
    fonts-nanum \
    fonts-nanum-coding \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 프로덕션 의존성만 복사 (builder에서)
COPY --from=builder /app/package*.json ./
RUN npm ci --omit=dev

# 빌드 결과물 복사
COPY --from=builder /app/dist ./dist

# 소스 내 .env는 복사하지 않음 (런타임에 환경변수 주입)
# COPY --from=builder /app/.env .env

CMD ["node", "dist/bot.js"]
