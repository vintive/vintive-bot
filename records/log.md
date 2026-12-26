# Decision & Issue Log

Newest entry on top. See `CLAUDE.md` for when to add an entry here vs. a ticket.

---
## 2026-12-26 - EC2 t3.small → t3.micro 다운사이즈, 불필요한 서비스 정리
- 월 EC2 비용이 약 $24였는데, 폴러 전환 후 실사용은 폴러 40MB·서버 전체 641MB(2GB 중)뿐이라 인스턴스가 과했음. EC2는 쓴 메모리가 아니라 인스턴스 크기로 과금되므로 이미지 삭제만으로는 비용이 안 줄었음.
- t3.micro(1GB, 스왑 2GB)로 변경 후 폴러 정상 기동 확인(used 약 350MB). 월 약 $9.5 절감 예상. 중지·시작으로 퍼블릭 IP가 바뀌었음(탄력적 IP 미사용).
- 서버에서 PM2 데몬(앱 0개, 잔재)·multipathd·udisks2·fwupd 비활성화. **snapd는 SSM 에이전트가 snap이라 유지**.
- 레거시 Playwright 봇(Chromium)을 다시 켜야 하면 1GB로는 부족 → t3.small로 올릴 것. Phase 2(웹훅)로 가면 EC2 자체를 내릴 수 있음.

## 2026-12-01 - 저장소 이름 변경 (vintive_saas → vintive-bot, vintive_adminweb → vintive-web)
- 이름이 실제 역할과 맞지 않았음: saas에는 주문 감지 봇만, adminweb에는 관리자 화면 외에 결제 페이지·계정 연동 API·크롬 확장까지 들어 있음.
- "주문을 잡는 쪽 = bot, 사람이 쓰는 화면과 API = web"으로 구분. GitHub 관례대로 하이픈 사용.
- 예전 주소는 GitHub이 자동 연결하지만, 같은 이름으로 새 저장소를 만들면 연결이 끊기므로 예전 이름은 재사용하지 말 것.

## 2026-12-01 - 저장소 공개 전환
- 이력서·포트폴리오에서 실제 코드를 보여주기 위해 vintive_saas, vintive_adminweb을 공개로 전환함.
- 전환 전 gitleaks로 전체 커밋 기록을 검사했고 실제 키는 없었음. 봇이 남긴 인스타 디버그 캡처 2장은 대화 상대 프로필이 보여 삭제함.
- 공개 상태라 이후 .env나 키를 실수로 커밋하면 바로 노출됨. 커밋 전 `git status`로 확인할 것.


## 2026-11-23 - 주문 댓글의 소수점 숫자는 슬롯 번호로 보지 않음
라이브 판매에서 "저요1.0"처럼 소수점 숫자는 가격(1만원) 표기로 쓰인다. 슬롯 매칭을 숫자 토큰 단위로 바꾸면서 소수점 토큰은 건너뛰기로 결정.
"1만원"처럼 정수+단위로 가격을 적는 경우는 여전히 슬롯 번호로 읽힐 수 있음. 실제 댓글 패턴을 더 모아 보고 필요하면 단위("만원", "원") 뒤 숫자를 제외하는 방향으로 확장.

## 2026-08-30 - 두 레포 전체 점검 (문서는 adminweb에)

봇(`vintive_Saas`) + 웹(`vintive_adminweb`) + Supabase 통합 점검. 산출 문서는 `vintive_adminweb/docs/ARCHITECTURE.md`, `vintive_adminweb/docs/REVIEW_2026-08-30.md`.
- 봇 관련 주요 이슈: 라이브 종료 감지 셀렉터가 느슨해(`ul`, `span > span`) 전용 모니터 루프가 안 끝날 수 있음(S11); 채팅 dedupe가 메모리에만 있어 재시작 시 재처리(S12); 주문 키워드/슬롯번호 매칭이 substring이라 오탐(S5); OAuth만 연동한 셀러는 `getMonitorableProfiles`에서 제외돼 봇이 안 봄(S7); DM 발송이 Playwright DOM 조작이라 취약(S18).
- `debug_now.png` 등 디버그 이미지가 레포 루트에 커밋됨(S19).
- 코드 수정은 아직 안 함.
