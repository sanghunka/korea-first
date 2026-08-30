# 테스트 가이드

Korea First는 로컬 픽스처와 공개 웹사이트를 함께 사용해 드롭다운 동작을 검증합니다. 생성되는 보고서와 스크린샷은 Git에서 제외된 `test-results/` 디렉터리에 저장됩니다.

## 준비

의존성과 Chrome for Testing을 설치합니다.

```bash
npm install
npm run cft:install
```

## 로컬 E2E 테스트

```bash
npm run test:e2e
```

압축해제된 확장 프로그램을 Chrome for Testing에 로드하고 결정적인 로컬 픽스처를 검사합니다. 대한민국 항목 순서, 기존 선택값 보존, 이벤트 발생, 동적 DOM, ARIA 컨트롤, 포털, 가상 목록, datalist, 열린 Shadow DOM, 프레임, 비활성화 복원과 비관련 컨트롤 미변경을 확인합니다.

## 실제 UI 구조 감사

```bash
npm run cft:audit
```

공개 컴포넌트 페이지에서 ARIA combobox, 비동기 목록, 웹 컴포넌트와 datalist 동작을 확인합니다. 결과는 `test-results/architectures/`에 저장됩니다.

## 공개 사이트 감사

```bash
npm run cft:sites
```

확장 프로그램을 적용하지 않은 기준 프로필과 적용한 프로필을 비교합니다. 국가 선택 컨트롤의 자동 정렬과 비관련 컨트롤 미변경 여부를 검사하며, 결과는 `test-results/sites/`에 저장됩니다.

공개 사이트의 구조 변경, 접속 제한과 일시적인 장애는 확장 프로그램 회귀와 구분해 기록합니다.

## 화면에서 직접 확인

```bash
npm run cft:run
```

압축해제된 확장 프로그램이 적용된 Chrome for Testing을 화면에 엽니다.

## 결과 분류

- `observed`: 실제 페이지에서 구조를 확인했지만 확장 프로그램 지원을 검증하지 않음
- `passed-live`: 실제 페이지 또는 실제 컴포넌트 런타임에서 확장 프로그램 동작을 검증함
- `passed-fixture`: 확장 프로그램을 로드한 결정적 로컬 픽스처에서 동작을 검증함
- `negative-pass`: 관련 없는 실제 컨트롤이 변경되지 않았음을 검증함
- `blocked`: 실제 페이지 검사를 실행할 수 없었으며 그 이유를 기록함

지원 구조별 테스트 대상과 검증 근거는 [드롭다운 지원 문서](dropdown-support.md)를 확인하세요.
