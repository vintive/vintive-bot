# Vintive Bot - EC2 배포 가이드

**대상:** AWS EC2 t3.small (2GB RAM), Ubuntu 22.04+

---

## 1. 사전 준비

### EC2 인스턴스
- **인스턴스 타입:** t3.small (2 vCPU, 2GB RAM)
- **OS:** Ubuntu 22.04 LTS
- **보안 그룹:** SSH(22) 인바운드만 열기 (봇은 아웃바운드만 사용)
- **스토리지:** 20GB 이상 권장

### 로컬에서 EC2 접속
```bash
ssh -i "your-key.pem" ubuntu@<EC2_퍼블릭_IP>
```

---

## 2. EC2 초기 설정 (최초 1회)

```bash
# 시스템 업데이트
sudo apt update && sudo apt upgrade -y

# Docker 설치
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
sudo usermod -aG docker ubuntu
# ⚠️ 로그아웃 후 재로그인 필요 (docker 그룹 적용)

# Docker Compose 설치
sudo apt install -y docker-compose-plugin
```

---

## 3. 프로젝트 배포

### 방법 A: Git으로 클론

```bash
cd ~
git clone https://github.com/DreamingLeopard74/vintive_Saas.git
cd vintive_Saas
```

### 방법 B: 로컬에서 SCP로 전송

```bash
# 로컬 터미널에서
scp -i "your-key.pem" -r /Users/apple/vintive_Saas ubuntu@<EC2_IP>:~/
ssh -i "your-key.pem" ubuntu@<EC2_IP>
cd ~/vintive_Saas
```

---

## 4. 환경 변수 설정

```bash
# .env 파일 생성
nano .env
```

**필수 내용:**
```
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

**선택 (t3.small 권장):**
```
BOT_CONCURRENCY=2
PROFILE_TIME_SLICE_MS=90000
ADMINWEB_BASE_URL=https://vintive-adminweb.vercel.app

# 하이브리드 모드 (기본: 사용) - 지연 최소화 (~15초)
HYBRID_MODE=true
SCOUT_INTERVAL_MS=15000
SCOUT_CONCURRENCY=5
# t3.small 메모리 부족 시 SCOUT_CONCURRENCY=3 권장
```

---

## 5. Docker 빌드 및 실행

```bash
# 이미지 빌드 (최초 5~10분 소요)
docker compose build

# 백그라운드 실행 (restart: always)
docker compose up -d

# 로그 확인
docker compose logs -f
# Ctrl+C로 로그 모드 종료 (컨테이너는 계속 실행)
```

---

## 6. 운영 명령어

> `bot`(Playwright 봇)은 `legacy` 프로파일이라 인자 없는 `docker compose up -d`로는 시작되지 않습니다.
> 평소 운영은 공식 API 폴러(`poller`)만 돌립니다.


| 명령어 | 설명 |
|--------|------|
| `docker compose ps` | 실행 상태 확인 |
| `docker compose logs -f` | 실시간 로그 (종료: Ctrl+C) |
| `docker compose logs --tail 100` | 최근 100줄 로그 |
| `docker compose restart` | 재시작 |
| `docker compose down` | 중지 (재시작 정책 해제) |
| `docker compose up -d --build` | 코드 변경 후 재빌드·재실행 (기본은 폴러 `poller`만 대상) |
| `docker compose up -d --build poller` | 폴러만 재빌드·재실행 |
| `docker compose --profile legacy up -d bot` | **레거시 Playwright 봇** 켜기 (쿠키 방식 셀러가 있을 때만) |

---

## 7. 업데이트 배포

```bash
cd ~/vintive_Saas

# Git 사용 시
git pull
docker compose up -d --build

# SCP 사용 시: 로컬에서 파일 전송 후
docker compose up -d --build
```

---

## 8. 트러블슈팅

### Chromium 실행 실패
```
Error: Failed to launch chromium
```
→ `docker-compose.yml`에 `shm_size: "512mb"` 설정 확인. Dockerfile의 `--disable-dev-shm-usage`도 적용되어 있음.

### 메모리 부족 (OOM)
→ `BOT_CONCURRENCY=1`로 낮추기. 또는 t3.medium 인스턴스로 업그레이드.

### Supabase 연결 실패
→ EC2 보안 그룹에서 **아웃바운드** HTTPS(443) 허용 확인. 기본적으로 전체 허용됨.

### 한글 깨짐
→ Dockerfile에 `fonts-nanum` 설치 확인. 재빌드: `docker compose build --no-cache`.

---

## 9. 체크리스트

- [x] EC2 인스턴스 생성 (t3.small, Ubuntu)
- [x] Docker + Docker Compose 설치
- [x] 프로젝트 복사 (git clone 또는 scp)
- [x] `.env` 파일 생성 (SUPABASE_URL, SUPABASE_KEY)
- [x] DB에 `profiles.instagram_session` 데이터 확인 (migrate-auth-to-db 또는 웹 연동)
- [x] `docker compose up -d` 실행
- [x] `docker compose logs -f`로 로그 확인

**전체 완료 시:** 봇이 EC2에서 24시간 실행 중입니다.
