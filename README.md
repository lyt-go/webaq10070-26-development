# 构建溯源审查台

登记构建产物溯源，核对编译版本中的依赖列表与签名摘要。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 构建产物 | `artifact` | 构建产物 | 产物路径、编译版本、签名摘要 |
| 依赖清单 | `dep` | 依赖清单 | 包名、安装版本、许可类型 |
| 锁定文件 | `lock` | 锁定文件 | 文件路径、锁定算法、锁定版本 |
| 许可证审计 | `license` | 许可证审计 | 许可名称、使用范围、合规判定 |
| 漏洞记录 | `vuln` | 漏洞记录 | 漏洞编号、受影响包、严重等级 |
| 补丁管理 | `patch` | 补丁管理 | 补丁编号、目标版本、应用时刻 |
| 构建配置 | `config` | 构建配置 | 配置键、配置值、生效环境 |
| 流水线记录 | `pipeline` | 流水线记录 | 运行编号、触发人、执行时长 |
| 签名验证 | `sign` | 签名验证 | 签名对象、签名算法、验证结果 |
| 环境变量 | `env_var` | 环境变量 | 变量键、脱敏值、注入方式 |
| 镜像层 | `docker` | 镜像层 | 层摘要、创建指令、层体积 |
| 构建缓存 | `cache2` | 构建缓存 | 缓存键、命中次数、失效规则 |
| 回滚记录 | `rollback` | 回滚记录 | 回滚版本、原版本号、回滚原因 |
| 构建标签 | `tag` | 构建标签 | 标签名称、绑定提交、创建时刻 |
| 构建监控 | `monitor` | 构建监控 | 监控项、阈值、当前值 |
| 审计日志 | `audit` | 审计日志 | 操作人、操作名称、操作时刻 |
| 密钥扫描 | `secrets` | 密钥扫描 | 扫描对象、命中规则、处理方式 |
| 部署验证 | `deploy` | 部署验证 | 部署环境、验证脚本、通过标记 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `build-trace-desk:entries` 这一项，或调用 `resetModule(模块)`。

## 部署验证 → 镜像层缺项办理

- 入口：`/deploy` 列表每行的「查看缺项」（`data-testid="view-gaps-<部署id>"`），
  或页头「缺项办理台」/ 侧边栏「部署缺项办理」（`/deploy/gaps` 总览，
  `/deploy/gaps/:deployId` 办理页 `src/views/DeployGapsView.vue`）。
- 缺项是独立可追查对象，持久化在 `localStorage` 键 `build-trace-desk:layer-gaps`
  （类型与种子见 `src/data/layer-gaps.ts`、`src/data/layer-gap-types.ts`）；
  部署列表筛选与缺项页环境/检查结果草稿保存在 `build-trace-desk:deploy-workstate`
  （`src/data/deploy-workstate.ts`），在缺项页与部署列表间往返后仍可继续处理。
- 核对规则在 `src/domain/layer-gap.ts`：层摘要规范化后精确匹配，且发布版本归一化
  （`v3.3.0` 与 `3.3.0` 视为同版）后一致才算本版证据。只有异版同摘要时结论为
  `cross_release`（“保存过的镜像层信息不能用于本次核验”），缺项保持 `open`，
  办结动作会被 `src/api/layer-gap-service.ts` 拒绝；本版材料到达后转为 `ready`，
  核验者可「继续所选缺项」并办结。第一次判断写入 `firstJudgment` 后不可覆盖，
  后续判断与事件追加在 `judgments` / `events` 中。
- 懒加载：办理页路由与 `GapEvidencePanel` 均为异步组件；核对资源组装模块
  `src/domain/layer-gap-evidence.ts` 只在展开某个缺项时由面板动态 `import()`
  并执行 `loadGapEvidence(gap)`，未展开不加载。
