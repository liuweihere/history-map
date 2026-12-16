# site · 静态地图舞台与 iPad 容器

`site/` 是「小星星历史地图馆」的前端渲染引擎，基于 Next.js 15（`output: "export"`）、React 19、MapLibre GL 与 Capacitor 8 构建。它**不存储也不硬编码任何历史或诗文内容**，只读消费从 `wiki/06_Exports/json/` 同步过来的静态 JSON。

## 目录结构

```text
site/
├── app/                         # Next.js App Router 入口与全局宣纸/朱砂视觉样式
├── components/                  # 常驻地图舞台（探索态/故事态/足迹态）、时间轴长河、抽屉与星槎手账组件
├── lib/                         # 数据加载、朝代阶段匹配、足迹几何插值与本地漫游进度（localStorage）
├── public/data/
│   ├── generated/               # sync:data 从 wiki/06_Exports/json/ 同步的构建产物（禁手改）
│   ├── jiangshan/               # 各参考阶段的朝代疆域、历史走廊与政权说明数据（带 LICENSE/NOTICE）
│   └── static/                  # 八大文化大区底衬等常驻静态地理图层
├── scripts/
│   ├── sync-history-data.mjs    # 原子同步并清理 generated/ 下的 JSON 产物
│   ├── run-next.mjs             # Next.js 开发与静态构建包装脚本
│   └── ship-ipad.mjs            # 同步 → 静态构建 → Capacitor iOS 同步 → Xcode 真机签名安装一键脚本
├── ios/                         # Capacitor iOS（iPad）原生壳工程
└── test/                        # JSDOM 组件集成测试与 Puppeteer 布局契约测试
```

## 常用命令

在仓库根目录执行（需 Node.js `>= 24`）：

```bash
# 从 wiki/06_Exports/json/ 同步最新数据到 site/public/data/generated/
npm --prefix site run sync:data

# 本地开发预览（http://localhost:3000）
npm --prefix site run dev

# 运行前端单元测试与浏览器布局测试
npm --prefix site test

# 生成纯静态站点产物（输出至 site/out/）
npm --prefix site run build

# 一键打包并安装到 USB 连接的 iPad 真机
npm --prefix site run ship-ipad
```

真机签名与首次信任开发者证书步骤见 [`.cursor/skills/publish-history/SKILL.md`](file:///Users/mialiu/Documents/GitHub/history-map/.cursor/skills/publish-history/SKILL.md)。
