# ADR-0005：中性扩展 SPI 与前后端单向分层边界

- **状态**：已采纳
- **日期**：2026-12-14

## 背景

随着外部扩展与自定义发行形态增多，开源底座如果直接内嵌特定环境的拦截器、模拟服务或双套前端构建入口，会导致核心业务代码被环境开关污染，也增加长期维护负担。

## 决策

1. **后端中性 SPI（`:shared` 与 `:ai`）**：
   - `SystemCapabilityProvider` / `SystemSettingGuard` / `ExportDecoratorSpi` / `ExportDataMasker` / `ProjectSchemaLoader` 继续作为标准扩展点。
   - 新增 `OperationGuard`（核心实体变更前保护钩子）、`EntityCountProvider`（只读总量查询，避免外部模块直接依赖持久化 Mapper）、`PublicEndpointProvider`（匿名路径扩展）以及 `:ai` 模块下的 `AiInvocationInterceptor`（AI 调用前拦截/降级）。
   - 所有 SPI 在开源版均通过 `@ConditionalOnMissingBean` 提供零开销默认空实现。
2. **前端唯一扩展入口与中性上下文（`client/src/extensions/`）**：
   - 移除废弃的 `XURI_EXT_ENTRY` / `@xuri-ext-entry`，统一使用 `VITE_EXTENSION_PROFILE` 将 `./extensions/bootstrap` 别名到外部入口。
   - 通过 `ExtensionRegistry`（支持 `routes` / `menus` / `slots` / `wrappers`）、`ExtensionRoot`、`ExtensionSlot` 与中性 `ActionGuard` / `RuntimeGuardProvider` 解耦运行态限制逻辑，开源业务页面不再直接感知任何外部模块路径。
3. **前端单向依赖纪律**：
   - `components/` 与 `layout/` 禁止反向依赖 `pages/`（`NoticeBell`、`FolderTree` 已上提至 `components/`）。

## 后果

- 开源底座保持 100% 业务纯净，外部扩展只需单向依赖公开 SPI 与前端插槽即可完成挂载，无需覆写核心文件。
