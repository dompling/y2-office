# cards-mahjong-svg

独立纯矢量 SVG 扑克牌（55 张）与四川麻将（28 张）资产包，无位图、无外链、无外部字体依赖。

## 目录结构（共 85 个文件）

- `cards/` — **55 个** 扑克牌 SVG（`viewBox="0 0 630 880"`，63×88 标准比例）
  - 四花色各 13 张：`spade-*.svg`, `heart-*.svg`, `club-*.svg`, `diamond-*.svg`（A, 2–10, J, Q, K）
  - 王牌：`joker-big.svg`（大王，黄铜+深红）、`joker-small.svg`（小王，深翠+薄荷银绿）
  - 牌背：`back.svg`（深翠 `#0A211D` + 黄铜 `#DFB36A` 对称纽索纹 guilloche）
- `mahjong/` — **28 个** 四川麻将 SVG（`viewBox="0 0 360 460"`）
  - 万子：`wan-1.svg` … `wan-9.svg`
  - 条子：`tiao-1.svg` … `tiao-9.svg`（含孔雀/鸟纹一条、红心九条）
  - 筒子：`tong-1.svg` … `tong-9.svg`（含 12 瓣莲花环纹一筒）
  - 牌背：`back.svg`（深翠绿拉丝竹纹光泽背面 + 象牙夹层立体厚度）
  - **不包含**任何风牌、三元牌、花牌或季节牌。
- `manifest.json` — 全部 83 个 SVG 的索引清单（路径、类别、花色、点数、中文标签、`viewBox`、宽高）。
- `README.md` — 本说明文件。

## 配色规范

- 深翠主色：`#0A211D` / `#133B33` / `#175942`
- 黄铜/古金：`#DFB36A` / `#F2D69A` / `#C49346` / `#8D6628`
- 深红：`#8F1D24` / `#B62A34` / `#5E1116`
- 象牙白釉面/亚麻纸：`#FAF7F0` / `#F0E9DB` / `#DED5C2`
- 川麻深蓝：`#15346D` / `#0D2045`；深绿：`#12583D` / `#0A3625`

## 集成方式

### 1. `<img>` 标签
```html
<img src="./cards/spade-A.svg" alt="黑桃A" width="126" height="176" />
<img src="./mahjong/tiao-1.svg" alt="一条" width="72" height="92" />
```

### 2. 内联 `<svg>`
直接将对应 `.svg` 内容嵌入 DOM，注意多张牌同页内联时如修改渐变/滤镜 ID 建议添加唯一前缀或使用 `<img>` / CSS `background-image` 隔离作用域。

### 3. Canvas `Image`
```js
const img = new Image();
img.onload = () => ctx.drawImage(img, x, y, 126, 176);
img.src = "./cards/back.svg";
```

## 纯矢量与合规校验说明

- 全部 83 个文件均通过 `xml.etree.ElementTree.parse` 合法 XML 校验。
- 精确 `viewBox`：扑克牌全为 `0 0 630 880`，川麻全为 `0 0 360 460`。
- 零 `<image>`、零 `data:image`、零 `base64`、零 `@font-face`、零外部 URL（仅保留 W3C 标准 SVG 命名空间 `xmlns="http://www.w3.org/2000/svg"`）。
- 川麻万字使用通用 CJK 衬线系统字体栈兜底（`Noto Serif CJK TC/SC`、`Songti SC`、`STSong`、`PMingLiU`、`SimSun`、`serif`），无需联网加载字体。
