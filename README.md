# 교실 도구

교사가 자주 쓰는 기능을 모은 웹 도구입니다: https://goeast29.github.io/classroom-tools/

별도 서버 없이 브라우저에서 동작합니다.

| 단계 | 도구 | 상태 |
|---|---|---|
| 1 | 기본 틀, QR코드 | 완료 |
| 2 | 단축 URL (숏.한국 API), 설정 | 완료 |
| 3 | 파일 변환 (이미지, PDF, HEIC) | 완료 |
| 4 | 용량 줄이기 (이미지, PDF) | 완료 |
| 5 | 글자 추출 (기기 내 인식, Gemini API) | 완료 |
| 6 | 앱으로 설치, GitHub Pages 배포 | 준비 중 |

## 지킬 것

- API 키는 코드에 넣지 않습니다. 설정 화면에서 각자 입력하고 그 브라우저와, 원하면 Chrome 비밀번호 관리자에만 저장합니다.
- 교사용입니다. Gemini API 약관상 18세 미만이 쓰는 서비스에는 넣을 수 없습니다.
- Gemini 무료 버전에는 학생 이름이나 성적 같은 개인정보를 보내지 않습니다.

## 구조

- `index.html`: 모든 도구의 화면
- `assets/js/app.js`: 도구 목록과 화면 전환 (새 도구를 더하는 방법도 여기에 적혀 있음)
- `assets/js/qr-panel.js`: 여러 도구가 함께 쓰는 QR코드 상자
- `assets/js/keys.js`: 서비스별 API 키 보관
- `assets/js/short-api.js`: 숏.한국 호출
- `assets/js/gemini-api.js`: 구글 AI(Gemini) 호출
- `assets/js/ocr-worker.js`: 컴퓨터 안에서 글자 읽기 (구글 AI 없이)
- `assets/js/key-vault.js`: 키를 Chrome 비밀번호 관리자에 저장하고 불러오기
- `assets/js/files.js`: 파일 종류 알아내기, 사진·PDF 변환, ZIP 만들기
- `assets/js/file-tool.js`: 파일 여러 개를 받아 처리하는 공용 화면
- `assets/js/shrink.js`: 사진과 PDF 용량 줄이기
- `assets/js/tools/`: 도구마다 파일 하나
- `assets/vendor/`: 외부 라이브러리 (수정하지 않은 원본)
  - [qrcode-generator](https://www.npmjs.com/package/qrcode-generator) 2.0.4 (MIT)
  - [heic-to](https://www.npmjs.com/package/heic-to) 1.6.7 (LGPL-3.0)
  - [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist) 6.5.438 (Apache-2.0)
  - [pdf-lib](https://www.npmjs.com/package/pdf-lib) 1.17.1 (MIT)
  - [fflate](https://www.npmjs.com/package/fflate) 0.8.4 (MIT)
  - [upng-js](https://www.npmjs.com/package/upng-js) 2.1.0 (MIT)
  - [onnxruntime-web](https://www.npmjs.com/package/onnxruntime-web) 1.31.1 (MIT)
  - PaddleOCR 모델 (Apache-2.0): 줄 찾기 PP-OCRv6 tiny, 한국어 인식 PP-OCRv5 mobile. [ONNX로 바꾼 파일](https://huggingface.co/snowfluke/ppu-paddle-ocr-models)을 이름만 바꿔 담음
