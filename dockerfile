# 1. Playwright + Node.js 20 버전이 포함된 공식 이미지 사용
FROM mcr.microsoft.com/playwright:v1.41.2-jammy

# 2. 작업 폴더 생성
WORKDIR /app

# 3. 패키지 파일 먼저 복사 (캐시 효율을 위해)
COPY package*.json ./

# 4. 의존성 설치 (ci 명령어가 더 빠르고 안정적)
RUN npm ci

# 5. 소스 코드 전체 복사
COPY . .

# 6. 타입스크립트 빌드 (자바스크립트로 변환)
# (tsconfig.json 설정에 따라 dist 폴더 등에 생성됨)
RUN npx tsc

# 7. 실행 명령어 (프로덕션 모드)
# 개발할 땐 ts-node를 썼지만, 배포할 땐 node로 실행하는 게 정석입니다.
CMD ["node", "dist/bot.js"]