# EROOM CINEMA 🎬

초등학교 특수학급 **이룸반**의 사회적응훈련(모의 영화관 이용 교육)을 위한 영화관 키오스크 웹앱입니다.

- 학생용 키오스크: https://ohseohyun7035-create.github.io/eroom-cinema/
- 교사 관리자: https://ohseohyun7035-create.github.io/eroom-cinema/teacher/

## 구성
| 폴더 | 내용 |
|---|---|
| `docs/index.html` | 학생용 키오스크 (영화 예매 · 스낵 구매 · 멤버십 카드 가상 결제 · 티켓/영수증) |
| `docs/teacher/` | 교사 관리자 페이지 (11개 메뉴) |
| `docs/assets/` | 공통 코드, 화면 디자인 |
| `supabase/functions/` | 서버 기능 (교사 계정 관리, 영수증 PDF 구글 드라이브 업로드) |

## 사용하는 서비스
- **Supabase** (프로젝트 `eroom-cinema`, 서울): 데이터베이스 · 교사 로그인 · 실시간 동기화 · 사진 저장
- **Google Apps Script**: 영수증·티켓 PDF를 만들어 구글 드라이브에 저장 (교사 관리자 › 구글 드라이브 설정에서 안내)
- **GitHub Pages**: `main` 브랜치의 `docs` 폴더를 자동으로 배포

실제 금융 결제는 연결되어 있지 않으며, 모든 결제는 교육용 가상 결제입니다.
