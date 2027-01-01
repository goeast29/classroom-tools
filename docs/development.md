# 교실 도구

교사가 자주 쓰는 기능을 모은 웹 도구입니다: https://goeast29.github.io/classroom-tools/

별도 서버 없이 브라우저에서 동작합니다.

| 단계 | 도구 | 상태 |
|---|---|---|
| 1 | 기본 틀, QR코드 | 완료 |
| 2 | 주소 단축 (숏.한국 API), 설정 | 완료 |
| 3 | 파일 변환 (이미지, PDF, HEIC) | 완료 |
| 4 | 용량 압축 (이미지, PDF) | 완료 |
| 5 | 글자 추출 (기기 내 인식, Gemini API) | 완료 |
| 6 | 앱으로 설치, 인터넷 없이 쓰기, GitHub Pages 배포 | 완료 |
| 7 | PDF 합치기·나누기 | 완료 |
| 8 | 얼굴 가리기 (기기 내 인식) | 완료 |
| 9 | 맞춤법 검사 (구글 AI) | 완료 |
| 10 | 글자 수 세기, QR코드 여러 개 인쇄 | 완료 |

## 디자인 규칙

- 모든 도구는 같은 종이 한 장입니다. 왼쪽에서 넣고 오른쪽에서 받습니다.
- 주황 단추는 만들기, 남색 단추는 가져가기입니다. 그림에서도 결과물은 주황색입니다.
- 높이, 모서리, 간격은 `style.css` 맨 위의 값만 씁니다.
- 맨 아래 오른쪽의 "만든 사람"(`.maker`)은 모든 사이트가 같은 값을 씁니다. 색 말고는 여기서만 바꾸지 않습니다.
- 썸네일은 모두 같은 크기입니다.
- 제목 옆 그림은 작으니 글자가 뭉개지는 도구는 `scenes.js` 의 `SMALL` 에 모양 하나만 크게 따로 그립니다.
- 빈 오른쪽 칸은 `data-ghost`(또는 `Scenes.ghost`)로 곧 나올 것을 옅게 보여줍니다.
- 안내, 오류, 완료는 `App.tell` 로 보여줍니다. 입력 칸 바로 아래의 짧은 도움말만 `.note` 를 씁니다.
- 움직임은 `motion.js` 의 것을 씁니다. 하는 일을 알려 주는 곳에만 넣고, 기기에서 움직임을 줄이면 바로 마지막 모습이 되어야 합니다.
- 썸네일 움직임은 모든 도구가 1초(`style.css` 의 `--play`)입니다. 그 도구가 하는 일을 보여주고 처음 그림으로 돌아와 끝납니다. 새 도구도 같습니다.

## 지킬 것

- API 키는 코드에 넣지 않습니다. 설정 화면에서 각자 입력하고 그 브라우저와, 원하면 Chrome 비밀번호 관리자에만 저장합니다.
- 교사용입니다. Gemini API 약관상 18세 미만이 쓰는 서비스에는 넣을 수 없습니다.
- Gemini 무료 버전에는 학생 이름이나 성적 같은 개인정보를 보내지 않습니다.

## 구조

- `index.html`: 모든 도구의 화면
- `assets/js/app.js`: 도구 목록과 화면 전환 (새 도구를 더하는 방법도 여기에 적혀 있음)
- `assets/js/motion.js`: 여러 도구가 함께 쓰는 움직임 (목록, 고르기, 복사)
- `assets/js/qr-panel.js`: 여러 도구가 함께 쓰는 QR코드 상자
- `assets/js/keys.js`: 서비스별 API 키 보관
- `assets/js/key-guide.js`, `assets/img/guide/`: 설정의 API 키 발급 가이드와 캡처. 숏.한국이나 구글의 화면이 바뀌면 새로 찍습니다. 진짜 키와 이메일이 보이지 않게 합니다.
- `assets/js/short-api.js`: 숏.한국 호출
- `assets/js/gemini-api.js`: 구글 AI(Gemini) 호출
- `assets/js/ocr-worker.js`: 컴퓨터 안에서 글자 읽기 (구글 AI 없이)
- `assets/js/key-vault.js`: 키를 Chrome 비밀번호 관리자에 저장하고 불러오기
- `assets/js/files.js`: 파일 종류 알아내기, 사진·PDF 변환, ZIP 만들기
- `assets/js/file-tool.js`: 파일 여러 개를 받아 처리하는 공용 화면
- `assets/js/shrink.js`: 사진과 PDF 용량 압축
- `assets/js/pdf-pages.js`: PDF 쪽을 떼어 새 PDF 로 묶기 (다른 쪽이 숨어 들어가지 않게 링크를 정리함)
- `assets/js/proofread.js`: 맞춤법 검사의 셈 (글 나누기, 원래 글과 견주어 고칠 곳 찾기)
- `assets/js/face-worker.js`: 컴퓨터 안에서 얼굴 찾기
- `assets/js/scenes.js`: 썸네일과 제목 옆에 쓰는 도구 그림
- `assets/js/install.js`: 앱으로 설치하기, 인터넷 없이 쓸 준비
- `sw.js`: 받은 파일을 저장해 두고 인터넷이 없을 때 쓰기
- `manifest.webmanifest`, `assets/icons/`: 앱 이름과 아이콘
- `index.html` 맨 위의 `Content-Security-Policy`: 이 사이트, 숏.한국, 구글 AI 말고는 연결을 막습니다. 새 외부 서비스를 쓰려면 `connect-src`에 주소를 더합니다. `'unsafe-eval'`은 HEIC 변환 라이브러리에 필요합니다.
- `assets/js/tools/`: 도구마다 파일 하나
- `assets/vendor/`: 외부 라이브러리 (수정하지 않은 원본). 이 폴더를 바꾸면 `sw.js`의 `VENDOR` 숫자를 올리고 `files.json`(인터넷 없이 쓸 때 받을 파일 목록, `["경로", 바이트 크기]`)을 고칩니다.
  - [SUIT](https://github.com/sun-typeface/SUIT) 2.0.5 (OFL-1.1)
  - [qrcode-generator](https://www.npmjs.com/package/qrcode-generator) 2.0.4 (MIT)
  - [heic-to](https://www.npmjs.com/package/heic-to) 1.6.7 (LGPL-3.0)
  - [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist) 6.5.438 (Apache-2.0)
  - [pdf-lib](https://www.npmjs.com/package/pdf-lib) 1.17.1 (MIT)
  - [fflate](https://www.npmjs.com/package/fflate) 0.8.4 (MIT)
  - [upng-js](https://www.npmjs.com/package/upng-js) 2.1.0 (MIT)
  - [onnxruntime-web](https://www.npmjs.com/package/onnxruntime-web) 1.31.1 (MIT)
  - 얼굴 가리기 썸네일(`assets/img/pearl.webp`): 요하네스 베르메르 〈진주 귀걸이를 한 소녀〉, 저작권이 끝난 작품. [위키미디어 공용](https://commons.wikimedia.org/wiki/File:1665_Girl_with_a_Pearl_Earring.jpg)
  - [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) 2026may (MIT): 얼굴 찾기
  - PaddleOCR 모델 (Apache-2.0): 줄 찾기 PP-OCRv6 tiny, 한국어 인식 PP-OCRv5 mobile. [ONNX로 바꾼 파일](https://huggingface.co/snowfluke/ppu-paddle-ocr-models)을 이름만 바꿔 담음
