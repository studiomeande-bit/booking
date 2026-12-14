# Threads 예약 글 대기열

폴더 하나 = 글 하나. `threads-queue/<YYMMDD-이름>/post.json` + 같은 폴더 사진(jpg/png, 1~20장, 파일 이름순으로 올라감).

```json
{ "at": "2026-12-16T10:00:00+01:00", "text": "올릴 문구 (500자 이내)", "until": "2026-12-19T09:00:00+01:00" }
```

- `at` 이 지나면 매시간 7분(`.github/workflows/threads-queue.yml`)에 올린다. `until`(선택)이 지나면 안 올린다.
- 실패하면 다음 시간에 다시, 12번까지. 결과는 post.json 에 기록된다(`postedAt`·`permalink` / `attempts`·`lastError` / `failedAt`).
- ⚠️ 이 저장소는 public — 폴더를 올리는 순간 문구·사진이 공개된다. 공개해도 되는 글만 넣을 것.
- 게시 승인은 사장님 몫: 문구·시각을 사장님이 확인한 뒤에만 폴더를 커밋한다.
