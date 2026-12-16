<p align="center">
<a href="README.zh-CN.md">简体中文</a> · <strong>English</strong>
</p>

<p align="center">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.png">
<img src="docs/images/banner-light.png" alt="Xuri Classroom — Open-Source Self-Hosted Exam & Learning Platform" width="100%">
</picture>
</p>

<div align="center">
<h3>All-in-One Open-Source Exam, Practice &amp; Assessment Platform</h3>
<p>Authoring · Paper Assembly · Online Testing · Grading · Analytics · Mistake Review · AI &amp; MCP</p>
</div>

<p align="center">
<a href="server/build.gradle"><img src="https://img.shields.io/badge/Java-25-303746?style=flat&labelColor=1F242D&color=2563EB" alt="Java 25"></a>&nbsp;
<a href="server/build.gradle"><img src="https://img.shields.io/badge/Spring%20Boot-4.1-303746?style=flat&labelColor=1F242D&color=16A34A" alt="Spring Boot 4.1"></a>&nbsp;
<a href="client/package.json"><img src="https://img.shields.io/badge/React-19-303746?style=flat&labelColor=1F242D&color=0284C7" alt="React 19"></a>&nbsp;
<a href="client/package.json"><img src="https://img.shields.io/badge/Ant%20Design-6-303746?style=flat&labelColor=1F242D&color=4F46E5" alt="Ant Design 6"></a>&nbsp;
<a href="docker-compose.yml"><img src="https://img.shields.io/badge/MySQL-8.0-303746?style=flat&labelColor=1F242D&color=0369A1" alt="MySQL 8"></a>
</p>

<p align="center">
<a href="https://github.com/Hermannmayer/xuri-classroom/releases"><img src="https://img.shields.io/github/v/release/Hermannmayer/xuri-classroom?style=flat&labelColor=303746&color=2563EB&label=Release" alt="Latest Release"></a>&nbsp;
<a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-303746?style=flat&labelColor=303746&color=0D9488" alt="AGPL-3.0"></a>&nbsp;
<a href="https://github.com/Hermannmayer/xuri-classroom/stargazers"><img src="https://img.shields.io/github/stars/Hermannmayer/xuri-classroom?style=flat&labelColor=303746&color=D97706&label=Stars" alt="GitHub Stars"></a>&nbsp;
<a href="https://hermannmayer.github.io/xuri-classroom/modules/ai"><img src="https://img.shields.io/badge/AI%20%26%20MCP-Ready-303746?style=flat&labelColor=303746&color=7C3AED" alt="AI & MCP Ready"></a>
</p>

<p align="center">
<strong>
<a href="https://hermannmayer.github.io/xuri-classroom/">Documentation</a> ·
<a href="https://exem.1618030.xyz">Live Demo</a> ·
<a href="#-30-second-quick-start">Quick Start</a> ·
<a href="#-product-tour">Product Tour</a> ·
<a href="#-key-features">Key Features</a> ·
<a href="#-open-source-vs-pro">Open Source vs Pro</a>
</strong>
</p>

## 🖼️ Product Tour

<p align="center">
<a href="docs/screenshots/01-project.png"><img src="docs/screenshots/01-project.png" width="49%" alt="Exam & Project Management"></a>
<a href="docs/screenshots/03-designer.png"><img src="docs/screenshots/03-designer.png" width="49%" alt="Visual Exam Designer"></a>
</p>
<p align="center">
<strong>Exam &amp; Project Hub</strong> (real-time status overview) · <strong>Visual Designer</strong> (20 question types + live mobile preview)
</p>

<p align="center">
<a href="docs/screenshots/02-answer.png"><img src="docs/screenshots/02-answer.png" width="49%" alt="Online Testing"></a>
<a href="docs/screenshots/04-data.png"><img src="docs/screenshots/04-data.png" width="49%" alt="Submission Analytics & Export"></a>
</p>
<p align="center">
<strong>Online Testing</strong> (single-question / scroll modes + proctoring) · <strong>Analytics &amp; Export</strong> (6D filtering + batch PDF/PNG/Excel)
</p>

<p align="center">
<a href="docs/screenshots/05-settings.png"><img src="docs/screenshots/05-settings.png" width="49%" alt="Publish Settings"></a>
<a href="docs/screenshots/06-permissions.png"><img src="docs/screenshots/06-permissions.png" width="49%" alt="RBAC Permissions"></a>
</p>
<p align="center">
<strong>Unified Publish Settings</strong> (display, limits, access control) · <strong>RBAC Permissions</strong> (permissions → roles → groups)
</p>

## ✨ Key Features

| Module | Highlights |
| ----- | ----- |
| **Exams & Papers** | Drag-and-drop designer with **20 question types**, question-bank assembly, and **one-click exam duplication**; server-enforced time windows, tab-switch limits (auto-submit), per-question lock mode, randomized order, and multi-attempt score history |
| **Surveys** | Anonymous, login-required, password, whitelist, IP/device quota, and deadline controls; progressive question delivery; ungraded by default with optional per-project scoring; completion rate and option distribution analytics |
| **Question Bank & Practice** | Full-type Excel & Word import (with automatic inline image row-mapping); global + per-bank tags; **instant-feedback practice mode** with lazy-loaded resume; automatic mistake notebook organized by exam & bank with "retry exam mistakes" |
| **AI Assistant & MCP** | Built-in AI assistant for **natural-language grading, paper assembly, exam QA, bank health checks, mistake drills, and announcement drafts**; native **MCP** support for Codex, Cursor, and VS Code ([AI Docs](https://hermannmayer.github.io/xuri-classroom/modules/ai)) |
| **Analytics & Batch Export** | 6-dimensional filtering (class, time range, submission, grading, score band, student name) with missing-submission lookup; batch export to **Excel, Score Sheet PDF, Answer Sheet PDF, Long PNG, and Sign-off Roster**; zero-dependency SVG dashboards |
| **RBAC & Security** | `Permission → Role → Group / User` model with primary + secondary groups and **group expiration dates**; server-side `@PreAuthorize` + data-scope aspects; dynamic user watermarks, copy protection, export password, and audit logs |
| **Theming & Accessibility** | **2D extensible theme system** (`Blueprint` / `Modern` × `Light` / `Dark`) + **6-level global font scaling (90%–175%)** tailored for accessibility and classroom projection |

<details>
<summary><strong>Expand for detailed feature breakdown</strong></summary>

* **Server-Enforced Proctoring**: Start/end windows, min/max duration, max tab switches (auto-submit on violation), timed checkpoint mode, question shuffling, and result visibility are all enforced server-side. Test-takers get question flagging, answer-sheet jump navigation, and automatic draft recovery.

* **Rich Import & Access Control**: Excel supports one sheet per question type plus a JSON fallback column for advanced schemas; Word import handles inline images and bracketed type tags. Question banks can be granted to groups or individuals, with password-protected, audited exports.

* **Role-Tailored Dashboards**: Dedicated Admin, Teacher, and Student home views showing cohort metrics, active exams, grading progress, score/pass-rate trends, and 14-day curves—rendered in native SVG with per-widget fault isolation.

* **Privacy & Zero Bundled Data**: The repository contains no business data; login credentials are encrypted via RSA; exports use one-time tokens or export passwords (never in URLs).

</details>

## 🚀 30-Second Quick Start

> Full installation guides live in the [**Deployment Docs**](https://hermannmayer.github.io/xuri-classroom/deploy/) (or see [**QUICKSTART.md**](QUICKSTART.md) for a single-screen walkthrough).

| Target | Method | Summary |
| ----- | ----- | ----- |
| **Docker (Recommended)** | [Docker Guide](https://hermannmayer.github.io/xuri-classroom/deploy/docker) | One command creates directories, generates random secrets, pulls images, and starts the stack |
| **Windows PC** | [Windows Portable](https://hermannmayer.github.io/xuri-classroom/deploy/windows) | Unzip and double-click `setup.cmd`—wizard downloads JRE 25 + MySQL 8 and initializes automatically |
| **Linux Server** | [Linux Package](https://hermannmayer.github.io/xuri-classroom/deploy/linux) | Extract and run `sudo bash install.sh --port 8080` to install as a `systemd` service |

### Docker One-Liner

```
curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/scripts/deploy/docker-one-line.sh | sudo bash

```

* Default URL: `http://<your-ip>:8080` · Default admin credentials: `admin / 123456` (**change immediately on first login**).

* Idempotent re-runs preserve `.env` and volumes (requires Docker Compose v2).

* Custom port or install directory:

  ```
  curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/scripts/deploy/docker-one-line.sh \
    | sudo APP_PORT=9090 XURI_HOME=/srv/xuri bash

  ```

<details>
<summary><strong>Expand for manual Docker, source build, and Windows / Linux instructions</strong></summary>

#### Manual Docker Compose (without script)

```
mkdir -p /opt/xuri-classroom && cd /opt/xuri-classroom
umask 077
{ echo "DB_PASSWORD=$(openssl rand -hex 16)"; echo "JWT_SECRET=$(openssl rand -base64 48)"; } > .env
curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/docker/compose-online.yaml \
  | docker compose --env-file .env -f - up -d

```

#### Local Repo Compose & Build from Source

```
# Pre-built image (no compilation)
cp .env.example .env      # Set DB_PASSWORD / JWT_SECRET and optional APP_PORT
docker compose up -d

# Build from source (requires Node 20.19+ and JDK 25)
docker compose -f docker-compose.build.yml up -d --build

```

#### Windows Portable Package

1. Download `xuri-classroom-<version>-windows-x64.zip` from [Releases](https://github.com/Hermannmayer/xuri-classroom/releases) and extract to a writable directory (e.g., `D:\xuri-classroom`, avoid `C:\Program Files`).

2. Double-click `setup.cmd` to download JRE 25 & MySQL 8 and initialize the database.

3. Data lives in `data/`, logs in `logs/`, stop via `stop.cmd`, and diagnose issues with `doctor.cmd`.

#### Linux Server Package

```
tar -xzf xuri-classroom-<version>-linux-x64.tar.gz
cd xuri-classroom-<version>-linux-x64
sudo bash install.sh --port 8080 --db-password 'your-strong-password'   # add --download-jre / --init-db if needed

```

Installs `xuri-classroom` as a `systemd` service with config in `/opt/xuri-classroom/app.env`. Uninstall via `sudo ./uninstall.sh`.

</details>

<details>
<summary><strong>Expand for upgrades, backups, and troubleshooting</strong></summary>

#### Upgrading (always back up first; never run <code>init-mysql.sql</code> on an existing database)

* **Docker one-line upgrade** (defaults to latest GitHub Release, backs up DB/files/`.env`, keeps volumes):

  ```
  curl -fsSL https://raw.githubusercontent.com/Hermannmayer/xuri-classroom/main/scripts/deploy/docker-one-line-upgrade.sh | sudo bash

  ```

* **Windows / Linux**: Stop service & back up database + files → extract new release without overwriting `data/`, `config/`, or `app.env` → run `upgrade.cmd` or `sudo bash upgrade.sh`.

* Verify `/api/system/version` (`version` & `schemaStatus`) after upgrading.

#### Data & Backup Locations

| Deployment | Database | Attachments |
| ----- | ----- | ----- |
| Windows Portable | `data/mysql/` | `data/files/` |
| Linux Package | Your MySQL data dir | `/opt/xuri-classroom/files/` |
| Docker | Volume `xuri-classroom-db-data` | Volume `xuri-classroom-app-files` |

Back up with `mysqldump --single-transaction` + archive the attachments directory. `init-mysql.sql` contains `DROP TABLE IF EXISTS` statements and is strictly for fresh databases.

#### Troubleshooting

| Symptom | Fix |
| ----- | ----- |
| Port `8080` in use | Change `PORT` in `config/app.env` (Windows), `--port` (Linux), or `APP_PORT` in `.env` (Docker) |
| Blank page / 404 | Ensure `SK_WEB_SPA_ENABLED=true` and reverse-proxy the entire app, not just `/api` |
| Login fails with valid password | Passwords are RSA-encrypted; use the browser or fetch `publicKey` from `/api/system` |
| Users logged out on restart | Set a fixed `SK_JWT_SECRET` instead of relying on the ephemeral generated key |
| HTTP 500 (`Unknown column`) after upgrade | Run the incremental migration SQL specified in the release notes |
| Unreachable on LAN | Allow the port through the host firewall (`ufw`, `firewall-cmd`, or Windows Defender) |

See the full [**FAQ**](https://hermannmayer.github.io/xuri-classroom/deploy/faq) and [**Upgrade Guide**](https://hermannmayer.github.io/xuri-classroom/deploy/upgrade) for more details.

</details>

## 🧩 Open Source vs Pro

Xuri Classroom follows an **Open-Core** model: the open-source edition delivers the complete exam, survey, question bank, practice, analytics, and AI/MCP workflow with no crippled core features, while the Pro edition extends it with scheduling and enterprise delivery capabilities.

| Capability | Open Source (AGPL-3.0) | Pro Edition |
| ----- | ----- | ----- |
| Exams, Surveys, 20-Type Visual Designer & Exam Duplication | ✅ | ✅ |
| Question Bank, Excel/Word Import, Practice Mode & Mistake Notebook | ✅ | ✅ |
| AI Assistant (Grading, Assembly, QA) & MCP Integration | ✅ | ✅ |
| 6D Analytics, Batch Multi-Format Exports, Watermarks & Audit Logs | ✅ | ✅ |
| RBAC, Group Expiration & 2D Extensible Theme System | ✅ | ✅ |
| Academic Scheduling & Timetable Suite (Batch Scheduling 2.0, Conflict Detection, Weekly Copy, Student Timetable) | — | ✅ |
| Runtime White-Label Branding (Logo, Site Title & Live Theme Overrides) | — | ✅ |
| Air-Gapped / Custom Enterprise Delivery & Commercial Support | — | ✅ |

## 🛠️ Tech Stack & Build Requirements

| Layer | Stack |
| ----- | ----- |
| **Frontend** | Vite 8 · React 19 · TypeScript · Ant Design 6 (embedded into the release JAR; no external Nginx required) |
| **Backend** | Java 25 · Spring Boot 4.1 · MyBatis-Plus 3.5 · Tomcat (dev port `7007`, release default `8080`) |
| **Database & Auth** | MySQL 8 · JWT + HttpOnly Cookie · `@PreAuthorize` + data-permission aspects |
| **Build Prerequisites** | **JDK 25** (enforced by Gradle Toolchain) · **Node ≥ 20.19** · **Python ≥ 3.8** (release & validation scripts) |

> See [docs/README.md](docs/README.md) for the module map and developer documentation (`npm run docs:dev` for local preview).

## 💬 Community & Contact

For deployment help, feature discussions, Pro edition inquiries, or custom enterprise delivery:

<table>
  <tr>
    <td align="center" width="240">
      <img src="docs/readme/wechat-qr.png" width="180" alt="WeChat QR Code" /><br />
      <b>WeChat</b><br />
      <sub>Scan to add on WeChat (Pro &amp; Enterprise Inquiries)</sub>
    </td>
    <td align="center" width="240">
      <img src="docs/readme/qq-group-qr.png" width="180" alt="QQ Group QR Code" /><br />
      <b>QQ Community Group</b><br />
      <sub>Group ID: <code>1132931823</code> (旭日云课堂交流群)</sub>
    </td>
  </tr>
</table>

* Bug reports & feature requests: [GitHub Issues](https://github.com/Hermannmayer/xuri-classroom/issues)

## 📄 License & Acknowledgements

* Licensed under **AGPL-3.0** starting from `v2.9.5` (earlier MIT-licensed releases remain unaffected). See [LICENSE](LICENSE) and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md).

* Portions of the backend foundation originate from [SurveyKing](https://github.com/javahuang/SurveyKing)—many thanks to the original authors.

<p align="center">
<a href="https://hermannmayer.github.io/xuri-classroom/">Documentation</a> ·
<a href="QUICKSTART.md">Quick Start</a> ·
<a href="https://github.com/Hermannmayer/xuri-classroom/issues/new">Report an Issue</a> ·
<a href="https://github.com/Hermannmayer/xuri-classroom/issues">Request a Feature</a>
</p>
