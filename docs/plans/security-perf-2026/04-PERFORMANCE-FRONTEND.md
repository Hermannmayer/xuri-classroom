# Phase 4：前端渲染流畅度与首屏瘦身执行规格

> **目标**：解决 80~150 题瀑布流问卷连续输入时的全量重渲染卡顿，并降低公开答题首屏（`/s/:id`）JS/CSS 传输体积（参照 `ADR-0004` 带宽瓶颈分析）。

---

## 任务 4.1：`RichTextContent` 消毒结果 `useMemo` 缓存与组件 memo 化

### 1. 现状与瓶颈
- `client/src/components/RichTextContent.tsx`（L41-46）在每次组件函数执行时同步调用 `DOMPurify.sanitize(html ?? '', ...)`，且内联创建配置对象。
- 在大问卷中，每道题的题干、说明、每个选项都挂载了 `RichTextContent`；一旦父组件触发重渲染，上百个 DOMPurify 实例会在同一帧内同步解析 HTML 字符串，导致输入掉帧。

### 2. 改动文件清单
1. `client/src/components/RichTextContent.tsx`

### 3. 具体实现要求
1. 将消毒配置提取为模块级不可变常量 `SANITIZE_CONFIG`：
   ```ts
   const SANITIZE_CONFIG = {
     ALLOWED_TAGS,
     ALLOWED_ATTR,
     FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'form', 'input', 'video'],
     FORBID_ATTR: ['onerror', 'onload', 'onclick'],
   };
   ```
2. 使用 `useMemo` 缓存消毒结果，仅当 `html` 变化时重新执行：
   ```ts
   const clean = useMemo(() => DOMPurify.sanitize(html ?? '', SANITIZE_CONFIG), [html]);
   ```
3. 将 `katex/dist/katex.min.css` 的顶层静态导入（L4）改为在 `useEffect` 检测到 `[data-formula]` 节点时与 `import('katex')` 同步按需加载（`Promise.all([import('katex'), import('katex/dist/katex.min.css')])`），避免不含数学公式的普通问卷加载 KaTeX CSS 与字体声明。
4. 使用 `memo(RichTextContent)` 导出组件。

### 4. 验收标准
- 父组件更新无关状态时，`DOMPurify.sanitize` 调用次数为 `0`；不含公式的公开答题页面网络面板不再请求 KaTeX 样式资源。

---

## 任务 4.2：`SchemaRenderer` 单题隔离渲染（消除大问卷输入卡顿）

### 1. 现状与瓶颈
- `client/src/renderer/SchemaRenderer.tsx`（L113, L136）在遍历渲染每道题时内联创建 `onChange={(value) => onChange(node.id, value)}`，且题型组件外层未做 `React.memo` 隔离。
- 瀑布流模式下，用户在第 1 题输入任意字符，会触发整卷所有题目组件重新执行函数体与 DOM Diff。

### 2. 改动文件清单
1. `client/src/renderer/SchemaRenderer.tsx`
2. 检查调用方回调稳定性：`client/src/pages/answer/PublicAnswer.tsx`（及预览/练习容器）

### 3. 具体实现要求
1. 在 `SchemaRenderer.tsx` 中抽取独立的 `QuestionNode` 子组件并用 `React.memo` 包裹：
   ```tsx
   interface QuestionNodeProps {
     node: SurveySchema;
     value: AnswerValue;
     onChange: (qId: string, value: AnswerValue) => void;
     mode: RenderMode;
     number?: number;
   }

   const QuestionNode = memo(function QuestionNode({
     node,
     value,
     onChange,
     mode,
     number,
   }: QuestionNodeProps) {
     const handleChange = useCallback(
       (nextValue: AnswerValue) => onChange(node.id, nextValue),
       [onChange, node.id],
     );
     // 渲染 File / 已注册题型 / 未注册占位
   });
   ```
2. 核查 `PublicAnswer.tsx`（以及传入 `SchemaRenderer` 的父组件），确保传给 `SchemaRenderer` 的 `onChange` 回调函数使用 `useCallback` 稳定引用（内部通过 `setValues((prev) => ({ ...prev, [qId]: val }))` 函数式更新，不依赖整份 `values` 对象），否则 `QuestionNode` 的 `memo` 会因 `onChange` 引用变化而失效。
3. 若存在跳题/显隐规则（`displays`），仅传递与当前 `node.id` 相关的子级 `displays` 切片或仅在 `displays[child.id]` 实际变化时触发对应子节点更新。

### 4. 验收标准
- 打开包含 80 题的瀑布流问卷，开启 React DevTools Profiler 录制，在单题输入框连续键入 10 个字符：每次按键仅触发 `PublicAnswer`、`SchemaRenderer` 和**当前 1 个 `QuestionNode`** 渲染，其余 79 个 `QuestionNode` 显示 `Did not render (memoized)`。

---

## 任务 4.3：Vite 构建分包清理与首屏包瘦身

### 1. 现状与瓶颈
- `client/vite.config.ts`（L95-107）中 `manualChunks` 配置了 `echarts` / `zrender`，但 `client/package.json` 并未依赖这两个库（无效规则）。
- 富文本编辑器 `@tiptap/*`、Word 预览 `docx-preview` 等仅后台/预览页使用的重型库，应明确拆分独立 chunk，避免被打包进公共依赖或首页入口 chunk。

### 2. 改动文件清单
1. `client/vite.config.ts`

### 3. 具体实现要求
1. 清理 `vite.config.ts` 中 `echarts` / `zrender` 无效分包规则。
2. 调整 `manualChunks(id)` 为实际依赖结构：
   ```ts
   manualChunks(id) {
     if (!id.includes('node_modules')) return undefined;
     if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/react-router')) {
       return 'react-vendor';
     }
     if (id.includes('/antd/') || id.includes('/@ant-design/')) {
       return 'antd-vendor';
     }
     if (id.includes('/@tiptap/')) {
       return 'tiptap-vendor';
     }
     if (id.includes('/docx-preview/')) {
       return 'docx-vendor';
     }
     if (id.includes('/katex/')) {
       return 'katex-vendor';
     }
     return undefined;
   }
   ```
3. 执行 `npm run build` 检查产物清单，确认公开答题路由 `/s/:id` 首次加载不会预拉取 `tiptap-vendor` 与 `docx-vendor`。

### 4. 验收标准
- `npm run check && npm run build` 零警告通过；公开答题首屏加载的 JS/CSS 总 gzip 体积相比基线（320KB）明显下降（目标 < 230KB）。
