import "dotenv/config";
import { withMeetings } from "../server/meetings/storage.js";

withMeetings(repo => repo.initialize())
  .then(() => console.log("회의 기록 전용 테이블 준비 완료 — 기존 테이블 변경 없음"))
  .catch(() => { console.error("회의 기록 초기화 실패. DATABASE_URL 연결·권한을 확인하세요."); process.exitCode = 1; });
