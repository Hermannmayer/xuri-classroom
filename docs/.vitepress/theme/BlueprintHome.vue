<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'

const { lang } = useData()
const isZh = computed(() => lang.value === 'zh-CN')

const tracks = computed(() =>
  isZh.value
    ? [
        {
          code: '01 // DEPLOY',
          title: '安装与运维',
          desc: '支持 1Panel / 宝塔面板、Docker Compose、Windows 便携包与 Linux 原生部署，数据全部保存在本地服务器。',
          links: [
            { text: '部署方式对比', href: '/deploy/' },
            { text: '1Panel / 宝塔面板', href: '/deploy/panel' },
            { text: 'Docker Compose', href: '/deploy/docker' },
            { text: 'Windows 便携包', href: '/deploy/windows' },
          ],
        },
        {
          code: '02 // OPERATION',
          title: '教务与日常使用',
          desc: '覆盖题库导入、防作弊组卷、自动判卷、多格式导出、班级权限与 AI 辅助批改全流程。',
          links: [
            { text: '10 分钟跑通第一场考试', href: '/guide/quickstart' },
            { text: '老师使用手册', href: '/guide/teacher' },
            { text: '学员使用手册', href: '/guide/student' },
            { text: 'AI 助手与 MCP 接入', href: '/guide/ai-and-mcp' },
          ],
        },
        {
          code: '03 // ENGINEERING',
          title: '二次开发与架构',
          desc: '文档与代码同仓校验，提供 16 篇源码模块索引、自动生成的接口/权限/表结构参考以及架构决策记录。',
          links: [
            { text: '本地开发环境', href: '/start/dev-setup' },
            { text: '系统架构总览', href: '/architecture/overview' },
            { text: '源码模块索引', href: '/modules/project' },
            { text: '权限点与数据库参考', href: '/reference/permissions' },
          ],
        },
      ]
    : [
        {
          code: '01 // DEPLOY',
          title: 'Installation & Ops',
          desc: 'Deploy via 1Panel / aaPanel, Docker Compose, Windows Portable, or native Linux. All data stays on your own server.',
          links: [
            { text: 'Deployment Comparison', href: '/deploy/' },
            { text: '1Panel / aaPanel', href: '/deploy/panel' },
            { text: 'Docker Compose', href: '/deploy/docker' },
            { text: 'Windows Portable', href: '/deploy/windows' },
          ],
        },
        {
          code: '02 // OPERATION',
          title: 'Teaching & Daily Use',
          desc: 'End-to-end workflows for question bank import, anti-cheat exams, auto-grading, multi-format export, class RBAC & AI grading.',
          links: [
            { text: '10-Minute Quickstart', href: '/guide/quickstart' },
            { text: 'Instructor Guide', href: '/guide/teacher' },
            { text: 'Student Guide', href: '/guide/student' },
            { text: 'AI Assistant & MCP', href: '/guide/ai-and-mcp' },
          ],
        },
        {
          code: '03 // ENGINEERING',
          title: 'Architecture & Dev',
          desc: 'Docs verified against code in the same repo, with 16 module guides, generated API/RBAC/schema references & ADRs.',
          links: [
            { text: 'Local Dev Setup', href: '/start/dev-setup' },
            { text: 'System Architecture', href: '/architecture/overview' },
            { text: 'Module Index', href: '/modules/project' },
            { text: 'Permissions & DB Schema', href: '/reference/permissions' },
          ],
        },
      ],
)

const specs = computed(() =>
  isZh.value
    ? [
        { k: 'RELEASE', v: 'v2.12.7 · AGPL-3.0' },
        { k: 'BACKEND', v: 'Java 25 · Spring Boot 4.1' },
        { k: 'FRONTEND', v: 'React 19 · Ant Design 6' },
        { k: 'DATABASE', v: 'MySQL 8.0（本地持久化）' },
        { k: 'AI / MCP', v: 'OpenAI 兼容 · 原生 MCP Server' },
        { k: 'SECURITY', v: 'RBAC · 动态水印 · 防复制 · 审计日志' },
      ]
    : [
        { k: 'RELEASE', v: 'v2.12.7 · AGPL-3.0' },
        { k: 'BACKEND', v: 'Java 25 · Spring Boot 4.1' },
        { k: 'FRONTEND', v: 'React 19 · Ant Design 6' },
        { k: 'DATABASE', v: 'MySQL 8.0 (Local Persistent)' },
        { k: 'AI / MCP', v: 'OpenAI Compatible · Native MCP Server' },
        { k: 'SECURITY', v: 'RBAC · Watermark · Anti-Copy · Audit Log' },
      ],
)

const previews = computed(() =>
  isZh.value
    ? [
        {
          code: 'FIG 01 // EXAM HUB',
          title: '考试与项目中心',
          src: '/screenshots/01-project.png',
        },
        {
          code: 'FIG 02 // VISUAL DESIGNER',
          title: '20 种题型可视化组卷',
          src: '/screenshots/03-designer.png',
        },
        {
          code: 'FIG 03 // ANALYTICS & EXPORT',
          title: '多维筛选与 PDF/长图/Excel 归档',
          src: '/screenshots/04-data.png',
        },
      ]
    : [
        {
          code: 'FIG 01 // EXAM HUB',
          title: 'Exam & Project Hub',
          src: '/screenshots/01-project.png',
        },
        {
          code: 'FIG 02 // VISUAL DESIGNER',
          title: 'Visual Designer (20+ Types)',
          src: '/screenshots/03-designer.png',
        },
        {
          code: 'FIG 03 // ANALYTICS & EXPORT',
          title: 'Analytics & PDF/Image/Excel Export',
          src: '/screenshots/04-data.png',
        },
      ],
)

const contacts = computed(() =>
  isZh.value
    ? [
        {
          code: 'CONTACT 01 // WECHAT',
          title: '微信交流与商务咨询',
          desc: '扫码添加微信（部署协助、Pro 商业版与企业定制交付咨询）',
          src: '/readme/wechat-qr.png',
          alt: '微信二维码',
        },
        {
          code: 'CONTACT 02 // QQ GROUP',
          title: 'QQ 社区交流群',
          desc: '群号：1132931823（旭日云课堂交流群，功能讨论与日常答疑）',
          src: '/readme/qq-group-qr.png',
          alt: 'QQ 交流群二维码',
        },
      ]
    : [
        {
          code: 'CONTACT 01 // WECHAT',
          title: 'WeChat',
          desc: 'Scan to add on WeChat (Deployment help, Pro & Enterprise inquiries)',
          src: '/readme/wechat-qr.png',
          alt: 'WeChat QR Code',
        },
        {
          code: 'CONTACT 02 // QQ GROUP',
          title: 'QQ Community Group',
          desc: 'Group ID: 1132931823 (Xuri Classroom Community & Q&A)',
          src: '/readme/qq-group-qr.png',
          alt: 'QQ Group QR Code',
        },
      ],
)
</script>

<template>
  <div class="bp-home">
    <!-- 顶部工程编号条 -->
    <div class="bp-meta-bar">
      <span>DOC // XURI-CLASSROOM</span>
      <span class="bp-meta-sep">/</span>
      <span>SELF-HOSTED EXAM &amp; LEARNING PLATFORM</span>
      <span class="bp-meta-right">REV 2.12.7</span>
    </div>

    <!-- Hero 主区 -->
    <section class="bp-hero">
      <div class="bp-hero-main">
        <div class="bp-kicker">OPEN-SOURCE · LOCAL-FIRST · ZERO CLOUD LOCK-IN</div>
        <h1 class="bp-title">{{ isZh ? '旭日云课堂' : 'Xuri Classroom' }}</h1>
        <p class="bp-subtitle">
          {{
            isZh
              ? '可完全私有化部署的在线考试、题库刷题与学情分析平台。适用于职业院校、培训机构与企业内训，单台本地电脑或内网服务器即可运行。'
              : 'A fully self-hosted online exam, question bank, and learning analytics platform. Built for vocational schools, training institutions, and enterprise training—runs on a single local machine or intranet server.'
          }}
        </p>
        <div class="bp-actions">
          <a class="bp-btn bp-btn-primary" :href="withBase('/deploy/')">
            {{ isZh ? '部署安装' : 'Deploy Now' }}
          </a>
          <a class="bp-btn bp-btn-secondary" :href="withBase('/guide/quickstart')">
            {{ isZh ? '10 分钟上手' : '10-Min Quickstart' }}
          </a>
          <a class="bp-btn bp-btn-ghost" href="https://exem.1618030.xyz" target="_blank" rel="noreferrer">
            {{ isZh ? '在线演示 ↗' : 'Live Demo ↗' }}
          </a>
        </div>
      </div>

      <!-- 右侧技术规格铭牌 -->
      <aside class="bp-spec-card">
        <div class="bp-spec-head">
          <img class="bp-spec-logo" :src="withBase('/logo.png')" :alt="isZh ? '旭日云课堂' : 'Xuri Classroom'" />
          <div>
            <div class="bp-spec-code">SYSTEM SPEC // OSS</div>
            <div class="bp-spec-name">Xuri Classroom</div>
          </div>
        </div>
        <dl class="bp-spec-list">
          <div v-for="item in specs" :key="item.k" class="bp-spec-row">
            <dt>{{ item.k }}</dt>
            <dd>{{ item.v }}</dd>
          </div>
        </dl>
      </aside>
    </section>

    <!-- 按角色分流的三栏工程卡片 -->
    <section class="bp-section">
      <div class="bp-section-head">
        <span class="bp-section-code">SEC 01 // ENTRYPOINTS</span>
        <h2>{{ isZh ? '按你的角色进入' : 'Choose Your Entrypoint' }}</h2>
      </div>
      <div class="bp-grid-3">
        <article v-for="track in tracks" :key="track.code" class="bp-card">
          <div class="bp-card-code">{{ track.code }}</div>
          <h3 class="bp-card-title">{{ track.title }}</h3>
          <p class="bp-card-desc">{{ track.desc }}</p>
          <ul class="bp-card-links">
            <li v-for="link in track.links" :key="link.href">
              <a :href="withBase(link.href)">{{ link.text }} →</a>
            </li>
          </ul>
        </article>
      </div>
    </section>

    <!-- 实拍界面图鉴 -->
    <section class="bp-section">
      <div class="bp-section-head">
        <span class="bp-section-code">SEC 02 // INTERFACE</span>
        <h2>{{ isZh ? '核心界面实拍' : 'Interface Showcase' }}</h2>
      </div>
      <div class="bp-grid-3">
        <figure v-for="fig in previews" :key="fig.code" class="bp-fig">
          <div class="bp-fig-bar">
            <span>{{ fig.code }}</span>
            <span>{{ fig.title }}</span>
          </div>
          <img :src="withBase(fig.src)" :alt="fig.title" loading="lazy" />
        </figure>
      </div>
    </section>

    <!-- 社区与联系方式 -->
    <section class="bp-section">
      <div class="bp-section-head">
        <span class="bp-section-code">SEC 03 // COMMUNITY &amp; SUPPORT</span>
        <h2>{{ isZh ? '联系与社区交流' : 'Community &amp; Support' }}</h2>
      </div>
      <div class="bp-grid-2">
        <div v-for="c in contacts" :key="c.code" class="bp-contact-card">
          <img class="bp-contact-qr" :src="withBase(c.src)" :alt="c.alt" loading="lazy" />
          <div class="bp-contact-info">
            <div class="bp-card-code">{{ c.code }}</div>
            <h3 class="bp-card-title">{{ c.title }}</h3>
            <p class="bp-contact-desc">{{ c.desc }}</p>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.bp-home {
  max-width: 1180px;
  margin: 0 auto;
  padding: 28px 24px 72px;
}

.bp-meta-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  letter-spacing: 0.06em;
  color: var(--bp-text-muted);
  border-top: 1px solid var(--bp-line-strong);
  border-bottom: 1px solid var(--bp-line);
  padding: 8px 0;
  margin-bottom: 28px;
}

.bp-meta-right {
  margin-left: auto;
  color: var(--bp-orange);
  font-weight: 600;
}

.bp-hero {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 28px;
  align-items: stretch;
  margin-bottom: 52px;
}

.bp-hero-main {
  background: var(--bp-surface);
  border: 1px solid var(--bp-line-strong);
  border-left: 4px solid var(--bp-orange);
  padding: 36px 32px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.bp-kicker {
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  letter-spacing: 0.08em;
  color: var(--bp-orange);
  margin-bottom: 12px;
}

.bp-title {
  font-size: 40px;
  line-height: 1.15;
  font-weight: 800;
  margin: 0 0 16px;
  color: var(--bp-text);
  letter-spacing: -0.02em;
}

.bp-subtitle {
  font-size: 16px;
  line-height: 1.7;
  color: var(--bp-text-soft);
  margin: 0 0 28px;
}

.bp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.bp-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 10px 20px;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
  border: 1px solid var(--bp-navy);
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.bp-btn-primary {
  background: var(--bp-navy);
  color: #ffffff;
}

.dark .bp-btn-primary {
  background: var(--bp-orange);
  border-color: var(--bp-orange);
}

.bp-btn-primary:hover {
  background: var(--bp-orange);
  border-color: var(--bp-orange);
  color: #ffffff;
}

.bp-btn-secondary {
  background: transparent;
  color: var(--bp-text);
  border-color: var(--bp-line-strong);
}

.bp-btn-secondary:hover {
  border-color: var(--bp-orange);
  color: var(--bp-orange);
}

.bp-btn-ghost {
  background: var(--bp-paper-deep);
  color: var(--bp-text-soft);
  border-color: var(--bp-line);
}

.bp-btn-ghost:hover {
  border-color: var(--bp-navy);
  color: var(--bp-text);
}

.bp-spec-card {
  background: var(--bp-surface);
  border: 1px solid var(--bp-line-strong);
  padding: 24px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.bp-spec-head {
  display: flex;
  align-items: center;
  gap: 14px;
  padding-bottom: 16px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--bp-line);
}

.bp-spec-logo {
  width: 52px;
  height: 52px;
  border: 1px solid var(--bp-line-strong);
  flex-shrink: 0;
}

.bp-spec-code {
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--bp-orange);
}

.bp-spec-name {
  font-size: 18px;
  font-weight: 700;
  color: var(--bp-text);
}

.bp-spec-list {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bp-spec-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  padding-bottom: 6px;
  border-bottom: 1px dashed var(--bp-line);
}

.bp-spec-row:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.bp-spec-row dt {
  font-family: var(--vp-font-family-mono);
  color: var(--bp-text-muted);
  flex-shrink: 0;
}

.bp-spec-row dd {
  margin: 0;
  text-align: right;
  color: var(--bp-text);
  font-weight: 500;
}

.bp-section {
  margin-bottom: 52px;
}

.bp-section-head {
  display: flex;
  align-items: baseline;
  gap: 14px;
  margin-bottom: 20px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--bp-line-strong);
}

.bp-section-code {
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  color: var(--bp-orange);
  letter-spacing: 0.06em;
}

.bp-section-head h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  color: var(--bp-text);
}

.bp-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 20px;
}

.bp-card {
  background: var(--bp-surface);
  border: 1px solid var(--bp-line);
  padding: 22px 20px;
  display: flex;
  flex-direction: column;
}

.bp-card:hover {
  border-color: var(--bp-navy);
}

.bp-card-code {
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  color: var(--bp-orange);
  margin-bottom: 8px;
}

.bp-card-title {
  margin: 0 0 10px;
  font-size: 18px;
  font-weight: 700;
  color: var(--bp-text);
}

.bp-card-desc {
  margin: 0 0 16px;
  font-size: 14px;
  line-height: 1.65;
  color: var(--bp-text-soft);
}

.bp-card-links {
  list-style: none;
  margin: auto 0 0;
  padding: 12px 0 0;
  border-top: 1px dashed var(--bp-line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bp-card-links a {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--bp-navy);
  text-decoration: none;
}

.dark .bp-card-links a {
  color: #f1f5f9;
}

.bp-card-links a:hover {
  color: var(--bp-orange);
}

.bp-fig {
  margin: 0;
  background: var(--bp-surface);
  border: 1px solid var(--bp-line);
  overflow: hidden;
}

.bp-fig-bar {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  background: var(--bp-paper-deep);
  border-bottom: 1px solid var(--bp-line);
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  color: var(--bp-text-soft);
}

.bp-fig img {
  display: block;
  width: 100%;
  height: auto;
}

.bp-grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}

.bp-contact-card {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 20px;
  background: var(--bp-surface);
  border: 1px solid var(--bp-line);
}

.bp-contact-card:hover {
  border-color: var(--bp-navy);
}

.bp-contact-qr {
  width: 120px;
  height: 120px;
  flex-shrink: 0;
  border: 1px solid var(--bp-line);
  background: #ffffff;
  padding: 4px;
  object-fit: contain;
}

.bp-contact-info {
  min-width: 0;
}

.bp-contact-desc {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--bp-text-soft);
}

@media (max-width: 960px) {
  .bp-hero,
  .bp-grid-3,
  .bp-grid-2 {
    grid-template-columns: 1fr;
  }
  .bp-contact-card {
    flex-direction: column;
    align-items: flex-start;
  }
  .bp-title {
    font-size: 32px;
  }
}
</style>
