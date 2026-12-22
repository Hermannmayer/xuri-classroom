import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 端口约定： */
const target = process.env.VITE_API_TARGET || 'http://127.0.0.1:7007';

const here = dirname(fileURLToPath(import.meta.url));

/** 版本优先取环境变量 APP_VERSION/VITE_APP_VERSION，其次仓库根 VERSION，再退回 package.json */
function detectVersion(): string {
  const envVer = (process.env.APP_VERSION || process.env.VITE_APP_VERSION || '').trim();
  if (envVer) return envVer;
  const candidates = [resolve(here, '../VERSION'), resolve(here, 'VERSION')];
  for (const file of candidates) {
    try {
      const value = readFileSync(file, 'utf8').trim();
      if (value) return value;
    } catch {
      // 继续尝试下一个来源
    }
  }
  try {
    return String(JSON.parse(readFileSync(resolve(here, 'package.json'), 'utf8')).version || '');
  } catch {
    return '';
  }
}



function detectGitSha(): string {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: here, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString('utf8')
      .trim();
  } catch {
    return '';
  }
}

/** 把版本与本次构建标识写进 index.html，后端 /api/system/version 读同一份 meta 做前后端比对 */
function appBuildMeta(): Plugin {
  return {
    name: 'app-build-meta',
    transformIndexHtml(html) {
      const version = detectVersion();
      const envBuildId = process.env.APP_BUILD_ID?.trim();
      const gitSha = envBuildId ? '' : detectGitSha();
      const buildId = envBuildId || (gitSha ? `${version}.${gitSha}` : version);
      let out = html;
      if (stripOssAttribution) {
        out = out
          .replace(/<!--\s*Powered by Xuri Classroom[\s\S]*?-->\s*\n?/i, '')
          .replace(/^\s*<meta\s+name=["']generator["'][^>]*>\s*\n?/im, '');
      }
      return out.replace(
        '</head>',
        '  <meta name="app-version" content="' +
          version +
          '" />\n    <meta name="app-build" content="' +
          buildId +
          '" />\n  </head>',
      );
    },
  };
}

/** 只有命令行显式带 --watch 才进入监听模式。
 *  NAS 的 web-watch 容器用 `vite build --watch`；CI 与本地发布用 `vite build`。
 *  早期把 build.watch 写死在这里，导致 CI 里 npm run build 构建完就挂在监听状态、
 *  GitHub Actions 的「构建前端」永远不结束。
 */
const isWatchMode = process.argv.includes('--watch') || process.argv.includes('-w');


const extProfile = process.env.VITE_EXTENSION_PROFILE?.trim();
const profileEntry = extProfile ? resolve(here, `src/extensions/pro/entry-${extProfile}.ts`) : '';
const bootstrapEntry =
  profileEntry && existsSync(profileEntry) ? profileEntry : resolve(here, 'src/extensions/bootstrap.ts');
const ossMetaStub = extProfile ? resolve(here, 'src/extensions/pro/ossMeta.stub.ts') : '';
const hasOssMetaStub = Boolean(ossMetaStub && existsSync(ossMetaStub));
const stripOssAttribution = Boolean(
  process.env.VITE_STRIP_OSS_META === 'true' || hasOssMetaStub,
);
const ossMetaDefaultPath = resolve(here, 'src/config/ossMeta.ts');

/** 当外部发行版提供自定义 ossMeta.stub.ts 时，在编译期替换默认 ossMeta 模块 */
function customOssMetaOverride(): Plugin {
  return {
    name: 'custom-oss-meta-override',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!hasOssMetaStub) return null;
      if (!source.endsWith('/config/ossMeta') && !source.endsWith('/config/ossMeta.ts') && source !== './ossMeta') {
        return null;
      }
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      if (resolved && resolved.id === ossMetaDefaultPath) {
        return ossMetaStub;
      }
      return null;
    },
  };
}

export default defineConfig({
  define: {
    __XURI_OSS_ATTRIBUTION__: JSON.stringify(!stripOssAttribution),
  },
  plugins: [customOssMetaOverride(), react(), appBuildMeta()],
  resolve: {
    alias: [
      { find: /^\.\/extensions\/bootstrap$/, replacement: bootstrapEntry },
    ],
  },
  server: {
    // 0.0.0.0：局域网内手机/同事也能用 http://<本机IP> 访问
    host: true,
    port: 80,
    strictPort: true,
    proxy: {
      // 走同源代理：后端用 HttpOnly cookie 存 JWT，跨域反而要多配 CORS
      '/api': { target, changeOrigin: false },
      '/captcha': { target, changeOrigin: false },
      '/files': { target, changeOrigin: false },
      // MCP 端点（P5）：生产 nginx 已单独转发 POST /mcp，dev server 不加这条会落到 index.html，
      // 「AI 与智能体」引导页里复制出来的地址在本机就验不通。
      '/mcp': { target, changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    // Vite 8 默认 target 为 baseline-widely-available（Safari 16.4+），会导致 iOS 14-16.3 及信创旧内核白屏；
    // 显式锁定到 Chrome 78 / Firefox 78 ESR / Safari 14，兼顾信创终端、Firefox ESR、旧款 iPhone 与微信 WKWebView。
    target: ['es2020', 'chrome78', 'edge88', 'firefox78', 'safari14'],
    cssTarget: ['chrome78', 'firefox78', 'safari14'],
    modulePreload: {
      resolveDependencies(_filename, deps) {
        return deps.filter(
          (dep) =>
            !dep.includes('tiptap-vendor') &&
            !dep.includes('katex-vendor') &&
            !dep.includes('docx-vendor'),
        );
      },
    },
    // vite build --watch 默认只监听 src 下的模块；VERSION / package.json 变了不会重建，
    // 导致常驻的 web-watch 容器升版后仍输出旧 app-version（前后端版本比对就会误报）。
    ...(isWatchMode
      ? {
          watch: {
            include: ['src/**', 'index.html', 'vite.config.ts', 'package.json', '../VERSION', 'VERSION'],
          },
        }
      : {}),
    // 生产用 web-watch 常驻 vite build --watch，nginx 直接读 dist。
    // 默认 emptyOutDir=true 会在每次构建开始时清空目录：一旦构建失败（例如依赖还没装好、
    // 或某次改动有语法错误），线上首页立刻 403，而且旧产物也没了。
    // 关掉之后：构建失败 = 目录保持原样（线上仍是上一版），成功 = 新 hash 文件与旧文件共存。
    // 代价是旧 assets 会累积：需要时在 NAS 上执行 docker exec xuri-live-web-watch find /web/dist/assets -type f -mtime +14 -delete。
    emptyOutDir: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/react-router')) {
            return 'react-vendor';
          }
          if (id.includes('/@ant-design/icons')) {
            return 'antd-icons-vendor';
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
        },
      },
    },
  },
});
