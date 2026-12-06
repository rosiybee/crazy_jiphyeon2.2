# 그래픽 / 사운드 에셋

현재 모든 그래픽은 `public/js/art.js`에서 Canvas 2D로 최초 로딩 시 한 번 그려 텍스처로 캐싱하고,
배경음악과 효과음은 `public/js/audio.js`에서 Web Audio API로 실시간 합성합니다.
예외: 첫 화면 배경 `title.jpg`(1672×941 비율 권장). 같은 이름으로 덮어쓰면 교체되며, 닉네임 입력창·시작 버튼 위치는 `public/css/style.css`의 `.nick-field` / `.title-start` 퍼센트 값으로 조정합니다.

## 이미지 교체 방법 (선택)
`public/js/scene.js`의 `makeCommonTextures()` / `makeMapTextures()`에서 같은 텍스처 키로
`this.load.image(key, 'assets/...')` 또는 `this.textures.addImage(key, img)`를 사용하면 교체할 수 있습니다.
게임 로직은 텍스처 키만 참조하므로 판정에는 영향이 없습니다.

| 텍스처 키 | 내용 | 권장 원본 |
|---|---|---|
| `mm_b{0..3}_{idle,w1,w2}` / `mme_{표정}` | 마시멜로 몸(굽기 단계·발 프레임) / 눈 | 116×124 |
| `mv_{type}` | 이동형 구조물 | 128~256px |
| `dc_{map}_{wall,floor}{1..3}_{0..2}` | 점진적 흔적 데칼 | 96×96 |
| `f_{type}_{w}x{h}_{0,1}` | 고정 가구 | 128~256px |
| `b_{type}` | 파괴 가능 장애물 | 128~256px |
| `it_{type}` | 아이템 | 128×128 |
| `balloon`, `fl_center`, `fl_arm`, `fl_tip`, `bubble` | 물풍선 / 물줄기 / 감금 물방울 | 128×128 |
| `floor_{map}`, `stage_{map}` | 맵 바닥 / 배경 | 720×624 / 1280×800 |

가구·장애물 이미지는 바닥 점유 영역의 좌하단 좌표(`footX`, `footY`)를 함께 지정해야 깊이 정렬이 맞습니다.

로고는 `public/js/logo.js`의 SVG로 생성됩니다. 맵 4종(office·mart·cafe·xmas)의 바닥/배경도 같은 키 규칙을 따릅니다.
