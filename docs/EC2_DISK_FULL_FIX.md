# EC2 디스크 부족 해결 가이드

## 증상

```
error: unable to create temporary file: No space left on device
fatal: failed to write object
```

```
failed to update builder last activity time: ... no space left on device
```

→ EC2 인스턴스 디스크가 가득 찼습니다.

---

## 1. 현재 디스크 사용량 확인

```bash
# 전체 디스크 사용량
df -h

# 각 디렉토리별 용량
sudo du -sh /* 2>/dev/null | sort -h
```

---

## 2. Docker 정리 (가장 효과적)

Docker 이미지·캐시가 많이 쌓일 수 있습니다.

```bash
# 사용하지 않는 Docker 리소스 모두 삭제
docker system prune -a -f

# 확인
docker system df
```

`-a`: 모든 미사용 이미지 포함  
`-f`: 확인 없이 실행

---

## 3. 추가 정리

```bash
# Docker 빌드 캐시만 삭제
docker builder prune -a -f

# 중지된 컨테이너 삭제
docker container prune -f

# 사용하지 않는 이미지 삭제
docker image prune -a -f

# 사용하지 않는 볼륨 삭제
docker volume prune -f
```

---

## 4. 로그 정리

```bash
# Docker 로그 크기 확인
sudo du -sh /var/lib/docker/containers/*

# 오래된 journal 로그
sudo journalctl --vacuum-time=3d
```

---

## 5. 정리 후 다시 시도

```bash
cd ~/vintive_Saas
git pull
docker compose up -d --build
```

---

## 6. 여전히 부족할 때

### 6.1 EBS 볼륨 확장

1. AWS 콘솔 → EC2 → Volumes
2. 해당 인스턴스의 볼륨 선택 → 크기 수정
3. 인스턴스에서 파티션 확장:

```bash
# 파티션 확인
lsblk

# 예: /dev/nvme0n1p1 사용
sudo growpart /dev/nvme0n1 1
sudo resize2fs /dev/nvme0n1p1
# 또는 xfs인 경우:
# sudo xfs_growfs /
```

### 6.2 스왑 추가 (임시 완화)

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

---

## 7. 예방

- 주기적으로 `docker system prune -a -f` 실행
- t3.small 기본 8GB는 부족할 수 있음 → 20GB 이상 권장
