# 작업 지침 (Claude Code용)

- 답변은 한국어. 사용량 절약: 확실한 건 묻지 말고 진행, 갈림길에서만 짧게 질문.
- 구조·데이터 모델·설정 절차는 `README.md` 참고.
- 사이트를 고칠 때마다 `index.html`의 `V` 값을 바꾼다(모든 JS·CSS 주소의 버전, 배포 직후 옛·새 파일 섞임 방지). 새 JS 파일은 같은 곳 `JS` 목록에 추가.
- 빌드 도구 없음(순수 ES 모듈). node/git이 없는 PC에서도 수정 가능해야 한다. 미리보기는 `serve.ps1`.
- 자동 시험은 `tests/`(가짜 Firestore + Playwright, `node tests/run-all.js`, 설명은 `tests/README.md`). 기능을 고치면 관련 시험을 돌리고, 바뀐 동작에 맞춰 시험도 고친다.
- 통계는 저장하지 않고 `js/stats.js`의 `compute()`가 매번 경기 기록에서 다시 계산한다.
- DB 문서는 지우지 않는다(`deleted:true`). Firestore는 중첩 배열·undefined를 받지 않는다.
- 사용자 계정으로 해야 하는 일(GitHub, Firebase)은 "여기를 눌러 주세요" 식으로 짧게 안내.
- 연동 서버는 `worker/worker.js`(Cloudflare Worker, 사용자가 대시보드에 붙여 넣어 배포). 고치면 `worker/worker.js`의 `WORKER_VER`와 `js/hook.js`의 `WORKER_VER`를 같은 새 값으로 올리고(관리 화면이 비교해 '옛 버전' 경고), 사용자에게 "다시 붙여 넣고 배포" 안내. 비밀값은 Worker에만 둔다.
- LOL.PS 추천 데이터는 스냅샷(`data/lolps-*.json`). 사용자가 'LOL.PS 갱신'을 요청하면 `python3 tools/lolps_fetch.py` 실행 후 V 올려 배포.
- 남은 일: 스크린샷/.rofl 자동 입력 검토(샘플 파일로 파싱 가능 여부부터), Firebase 연결 후 실기기 테스트, Worker는 배포 완료(https://naejeonpot.idairo0401.workers.dev, 디스코드 알림·라이엇 갱신 실동작 확인, 라이엇 Personal API Key 사용 중). 2026-11-17 Blaze로 전환: 관리 화면 사용량·예상 요금, 채팅창 머리의 남은 무료 한도·이번 달 요금, 30분마다 사용량 감시 디스코드 알림(Cron `*/30 * * * *`, 기록은 `ops/alerts`). 요금 단가는 서울 추정치라 실제 청구서와 대조 필요.
