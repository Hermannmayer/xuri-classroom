package cn.surveyking.server.api;

import cn.surveyking.server.core.uitls.OutboundUrlGuard;
import cn.surveyking.server.core.uitls.SecurityContextUtils;
import cn.surveyking.server.domain.dto.SystemInfo;
import cn.surveyking.server.domain.dto.UpdateCheckView;
import cn.surveyking.server.domain.dto.UpdateDownloadStatus;
import cn.surveyking.server.schema.SchemaUpgradeResult;
import cn.surveyking.server.schema.SchemaUpgradeService;
import cn.surveyking.server.service.NoticeService;
import cn.surveyking.server.service.SystemService;
import jakarta.validation.ValidationException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 系统版本信息、数据库 Schema 升级与在线更新接口。
 */
@Slf4j
@RestController
@RequestMapping("${api.prefix}/system")
@RequiredArgsConstructor
public class SystemUpdateApi {

	private final SystemService systemService;

	private final ObjectMapper objectMapper;

	private final SchemaUpgradeService schemaUpgradeService;

	private final NoticeService noticeService;

	private final UpdateDownloadService updateDownloadService;

	@Value("${version}")
	private String currentVersion;

	@Value("${update.manifest-url:}")
	private String manifestUrl;

	@Value("${update.github-repo:}")
	private String githubRepo;

	@Value("${update.github-api-base:https://api.github.com}")
	private String githubApiBase;

	@Value("${update.check-interval-hours:24}")
	private long checkIntervalHours;

	@Value("${update.download-proxy:}")
	private String downloadProxy;

	@Value("${update.download-mirrors:}")
	private String downloadMirrors;

	@Value("${file-storage.local.root-path:./files}")
	private String fileRootPath;

	@Value("${xuri.update-check.enabled:true}")
	private boolean updateCheckEnabled;

	private void ensureUpdateCheckEnabled() {
		if (!updateCheckEnabled) {
			throw new org.springframework.web.server.ResponseStatusException(
					org.springframework.http.HttpStatus.FORBIDDEN, "当前部署版本已关闭在线更新检查");
		}
	}

	private volatile String webBuildCache;

	private volatile UpdateCheckView cachedUpdate;

	private volatile long updateCheckedAt;

	private volatile boolean lastCheckFailed;

	/** 系统设置更新源变更时清除更新检查缓存 */
	public void invalidateCache() {
		cachedUpdate = null;
		updateCheckedAt = 0;
		systemService.clearUpdateStatus();
	}

	private String webBuild() {
		if (webBuildCache != null) {
			return webBuildCache;
		}
		ClassPathResource index = new ClassPathResource("static/index.html");
		if (!index.exists()) {
			return null;
		}
		try (InputStream in = index.getInputStream()) {
			String html = new String(in.readAllBytes(), StandardCharsets.UTF_8);
			var matcher = java.util.regex.Pattern.compile("<meta\\s+name=\"app-build\"\\s+content=\"([^\"]+)\"")
					.matcher(html);
			webBuildCache = matcher.find() ? matcher.group(1) : "";
		}
		catch (IOException e) {
			log.warn("读取前端构建标识失败：{}", e.getMessage());
			webBuildCache = "";
		}
		return webBuildCache;
	}

	@GetMapping("/version")
	public Map<String, Object> version() {
		Map<String, Object> view = new LinkedHashMap<>();
		view.put("version", currentVersion);
		view.put("webBuild", webBuild());

		SchemaUpgradeResult schema = schemaUpgradeService.getLastResult();
		if (schema != null) {
			view.put("schemaStatus", schema.getStatus() == null ? null : schema.getStatus().name());
			if (SecurityContextUtils.isAdmin()) {
				view.put("schemaVersion", schema.getDbVersion());
				view.put("schemaAppVersion", schema.getAppVersion());
				view.put("schemaMessage", schema.getMessage());
				view.put("schemaAppliedScripts", schema.getAppliedScripts());
			}
		}
		return view;
	}

	/** 手动检查并升级数据库结构 */
	@PostMapping("/schema/upgrade")
	@PreAuthorize("hasRole('admin')")
	public SchemaUpgradeResult upgradeSchema() {
		SchemaUpgradeResult result = schemaUpgradeService.ensureUpToDate();
		log.info("手动结构升级：status={}，db={}，applied={}", result.getStatus(), result.getDbVersion(),
				result.getAppliedScripts());
		return result;
	}

	@GetMapping("/update/check")
	@PreAuthorize("hasRole('admin')")
	public UpdateCheckView checkUpdate(@RequestParam(value = "force", defaultValue = "false") boolean force) {
		ensureUpdateCheckEnabled();
		SystemInfo.SystemSetting setting = updateSetting();
		boolean enabled = setting == null || !Boolean.FALSE.equals(setting.getUpdateCheckEnabled());
		long intervalHours = setting != null && setting.getUpdateCheckIntervalHours() != null
				? Math.max(1, setting.getUpdateCheckIntervalHours()) : Math.max(1L, checkIntervalHours);
		long now = System.currentTimeMillis();
		long intervalMs = intervalHours * 3600_000L;
		long effectiveMs = lastCheckFailed ? Math.min(intervalMs, 3600_000L) : intervalMs;
		if (!force && cachedUpdate != null && now - updateCheckedAt < effectiveMs) {
			return cachedUpdate;
		}
		if (!force && cachedUpdate == null) {
			SystemInfo.UpdateStatus stored = systemService.getUpdateStatus();
			if (stored != null && stored.getCheckedAt() != null && now - stored.getCheckedAt() < effectiveMs
					&& !Boolean.TRUE.equals(stored.getHasUpdate())
					&& java.util.Objects.equals(currentVersion, stored.getCurrentVersion())) {
				UpdateCheckView view = new UpdateCheckView();
				view.setCheckedAt(stored.getCheckedAt());
				view.setCurrentVersion(stored.getCurrentVersion());
				view.setLatestVersion(stored.getLatestVersion());
				view.setHasUpdate(Boolean.TRUE.equals(stored.getHasUpdate()));
				view.setEnabled(Boolean.TRUE.equals(stored.getEnabled()));
				view.setError(stored.getError());
				view.setChannel(stored.getChannel());
				cachedUpdate = view;
				updateCheckedAt = stored.getCheckedAt();
				return view;
			}
		}

		UpdateCheckView view = new UpdateCheckView();
		view.setCurrentVersion(currentVersion);
		if (!enabled) {
			view.setEnabled(false);
			lastCheckFailed = false;
			rememberUpdate(view, now);
			return view;
		}

		String effectiveManifest = setting != null && StringUtils.hasText(setting.getUpdateManifestUrl())
				? setting.getUpdateManifestUrl() : manifestUrl;
		String effectiveRepo = setting != null && StringUtils.hasText(setting.getUpdateGithubRepo())
				? setting.getUpdateGithubRepo() : githubRepo;
		String effectiveApiBase = setting != null && StringUtils.hasText(setting.getUpdateApiBase())
				? setting.getUpdateApiBase() : githubApiBase;
		boolean useManifest = StringUtils.hasText(effectiveManifest);
		boolean useGithub = StringUtils.hasText(effectiveRepo);
		if (!useManifest && !useGithub) {
			view.setEnabled(false);
			lastCheckFailed = false;
			rememberUpdate(view, now);
			return view;
		}

		view.setEnabled(true);
		try {
			if (useManifest) {
				try {
					fillFromManifest(view, effectiveManifest);
					if (view.getLatestVersion() == null) {
						throw new IllegalStateException("更新清单没有版本号");
					}
				}
				catch (Exception manifestError) {
					if (!useGithub) {
						throw manifestError;
					}
					try {
						fillFromGithub(view, effectiveRepo, effectiveApiBase);
					}
					catch (Exception githubError) {
						throw new IllegalStateException("更新清单失败：" + shortError(manifestError)
								+ "；GitHub 检查失败：" + shortError(githubError));
					}
				}
			}
			else {
				fillFromGithub(view, effectiveRepo, effectiveApiBase);
			}
			lastCheckFailed = false;
		}
		catch (Exception e) {
			view.setHasUpdate(false);
			view.setError(e.getMessage() == null ? "检查更新失败" : e.getMessage());
			lastCheckFailed = true;
		}
		rememberUpdate(view, now);
		recordUpdateNotice(view);
		return view;
	}

	@GetMapping("/update/pending")
	@PreAuthorize("hasRole('admin')")
	public Map<String, Object> updatePending() {
		ensureUpdateCheckEnabled();
		Path dir = Paths.get(fileRootPath, "update").toAbsolutePath().normalize();
		Path flag = dir.resolve("apply.flag");
		Path jar = dir.resolve("app.jar");
		Map<String, Object> result = new LinkedHashMap<>();
		boolean pending = Files.isRegularFile(flag);
		result.put("pending", pending);
		result.put("canApply", updateDownloadService.canApply());
		try {
			if (pending) {
				for (String line : Files.readString(flag, StandardCharsets.UTF_8).split("\\n")) {
					int eq = line.indexOf('=');
					if (eq > 0) {
						result.put(line.substring(0, eq).trim(), line.substring(eq + 1).trim());
					}
				}
			}
			if (Files.isRegularFile(jar)) {
				result.put("size", Files.size(jar));
				result.put("downloadedAt", Files.getLastModifiedTime(jar).toMillis());
			}
		}
		catch (Exception e) {
			log.warn("读取更新状态失败", e);
		}
		return result;
	}

	@PreAuthorize("hasRole('admin')")
	@PostMapping("/update/download")
	public UpdateDownloadStatus downloadUpdate() {
		ensureUpdateCheckEnabled();
		UpdateCheckView view = checkUpdate(true);
		Map<String, UpdateCheckView.Asset> assets = view.getAssets();
		UpdateCheckView.Asset asset = assets == null ? null : assets.get("jar");
		if (asset == null || !StringUtils.hasText(asset.getUrl())) {
			throw new ValidationException("这个版本没有可下载的 jar：Release 里没带 update.json，或里面缺 jar 资产");
		}
		SystemInfo.SystemSetting setting = updateSetting();
		String customMirrors = setting != null && StringUtils.hasText(setting.getUpdateDownloadMirrors())
				? setting.getUpdateDownloadMirrors() : null;
		return updateDownloadService.start(view.getLatestVersion(), asset, customMirrors);
	}

	@PreAuthorize("hasRole('admin')")
	@GetMapping("/update/download/status")
	public UpdateDownloadStatus downloadStatus() {
		ensureUpdateCheckEnabled();
		return updateDownloadService.status();
	}

	@PreAuthorize("hasRole('admin')")
	@GetMapping("/update/downloads")
	public Map<String, Object> downloadHistory() {
		ensureUpdateCheckEnabled();
		List<Map<String, Object>> items = updateDownloadService.history();
		Map<String, Object> result = new LinkedHashMap<>();
		result.put("items", items);
		result.put("count", items.size());
		return result;
	}

	@PreAuthorize("hasRole('admin')")
	@DeleteMapping("/update/downloads/{version}")
	public void deleteDownload(@PathVariable String version) {
		ensureUpdateCheckEnabled();
		updateDownloadService.delete(version);
	}

	@PreAuthorize("hasRole('admin')")
	@PostMapping("/update/downloads/delete")
	public void deleteDownloadPost(@RequestBody Map<String, String> body) {
		ensureUpdateCheckEnabled();
		updateDownloadService.delete(body == null ? null : body.get("version"));
	}

	@PreAuthorize("hasRole('admin')")
	@PostMapping("/update/downloads/clear")
	public void clearDownloads() {
		ensureUpdateCheckEnabled();
		updateDownloadService.clear();
	}

	@PreAuthorize("hasRole('admin')")
	@PostMapping("/update/apply")
	public Map<String, Object> applyUpdate() {
		ensureUpdateCheckEnabled();
		return updateDownloadService.apply();
	}

	private SystemInfo.SystemSetting updateSetting() {
		try {
			SystemInfo info = systemService.getSystemInfo();
			return info == null ? null : info.getSetting();
		}
		catch (RuntimeException e) {
			return null;
		}
	}

	private SystemInfo.UpdateStatus toStoredStatus(UpdateCheckView view) {
		SystemInfo.UpdateStatus status = new SystemInfo.UpdateStatus();
		status.setCheckedAt(view.getCheckedAt());
		status.setCurrentVersion(view.getCurrentVersion());
		status.setLatestVersion(view.getLatestVersion());
		status.setHasUpdate(view.isHasUpdate());
		status.setEnabled(view.isEnabled());
		status.setError(truncate(view.getError(), 500));
		status.setChannel(view.getChannel());
		return status;
	}

	private void rememberUpdate(UpdateCheckView view, long now) {
		view.setCheckedAt(now);
		cachedUpdate = view;
		updateCheckedAt = now;
		try {
			systemService.saveUpdateStatus(toStoredStatus(view));
		}
		catch (RuntimeException e) {
			log.warn("保存更新检查状态失败", e);
		}
	}

	private void recordUpdateNotice(UpdateCheckView view) {
		try {
			noticeService.recordSystemUpdate(view);
		}
		catch (RuntimeException e) {
			log.warn("写入系统更新公告失败 version={}", view == null ? null : view.getLatestVersion(), e);
		}
	}

	private void fillFromManifest(UpdateCheckView view, String manifestUrl) throws Exception {
		HttpURLConnection connection = null;
		try {
			connection = OutboundUrlGuard.openSafeConnection(manifestUrl, 5, conn -> {
				conn.setConnectTimeout(5000);
				conn.setReadTimeout(5000);
				conn.setRequestProperty("Accept", "application/json");
			});
			int status = connection.getResponseCode();
			if (status < 200 || status >= 300) {
				throw new IllegalStateException("更新清单返回 HTTP " + status);
			}
			try (InputStream input = connection.getInputStream()) {
				Map<String, Object> manifest = objectMapper.readValue(input, new TypeReference<Map<String, Object>>() {
				});
				String latest = asText(manifest.get("version"));
				view.setLatestVersion(latest);
				view.setNotes(truncate(asText(manifest.get("notes")), 800));
				view.setDownloadUrl(asText(manifest.get("url")));
				view.setPublishedAt(asText(manifest.get("publishedAt")));
				view.setChannel(asText(manifest.get("channel")));
				view.setHasUpdate(latest != null && compareVersion(latest, currentVersion) > 0);

				Object rawAssets = manifest.get("assets");
				if (rawAssets instanceof Map<?, ?> map) {
					Map<String, UpdateCheckView.Asset> assets = new LinkedHashMap<>();
					for (Map.Entry<?, ?> entry : map.entrySet()) {
						if (!(entry.getValue() instanceof Map<?, ?> item)) {
							continue;
						}
						UpdateCheckView.Asset asset = new UpdateCheckView.Asset();
						asset.setFile(asText(item.get("file")));
						asset.setUrl(asText(item.get("url")));
						asset.setSha256(asText(item.get("sha256")));
						Object size = item.get("size");
						asset.setSize(size instanceof Number number ? number.longValue() : null);
						assets.put(String.valueOf(entry.getKey()), asset);
					}
					view.setAssets(assets);
				}
			}
		}
		finally {
			if (connection != null) {
				connection.disconnect();
			}
		}
	}

	private static final java.util.regex.Pattern GITHUB_REPO_PATTERN = java.util.regex.Pattern
			.compile("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$");

	private void fillFromGithub(UpdateCheckView view, String githubRepo, String githubApiBase) throws Exception {
		String repo = githubRepo == null ? "" : githubRepo.trim();
		if (!GITHUB_REPO_PATTERN.matcher(repo).matches()) {
			throw new IllegalArgumentException("GitHub 仓库格式不合法，应为 owner/repo");
		}
		String base = StringUtils.hasText(githubApiBase) ? githubApiBase.trim() : "https://api.github.com";
		String url = base.replaceAll("/+$", "") + "/repos/" + repo + "/releases/latest";
		HttpURLConnection connection = null;
		try {
			connection = OutboundUrlGuard.openSafeConnection(url, 5, conn -> {
				conn.setConnectTimeout(5000);
				conn.setReadTimeout(5000);
				conn.setRequestProperty("Accept", "application/vnd.github+json");
				conn.setRequestProperty("User-Agent", "xuri-classroom/" + currentVersion);
			});
			int status = connection.getResponseCode();
			if (status == 404) {
				throw new IllegalStateException("GitHub 仓库还没有 Release：" + githubRepo);
			}
			if (status < 200 || status >= 300) {
				throw new IllegalStateException("GitHub 返回 HTTP " + status);
			}
			try (InputStream input = connection.getInputStream()) {
				Map<String, Object> release = objectMapper.readValue(input, new TypeReference<Map<String, Object>>() {
				});
				String tag = asText(release.get("tag_name"));
				String latest = tag == null ? null : tag.replaceFirst("^[vV]", "");
				view.setLatestVersion(latest);
				view.setNotes(truncate(asText(release.get("body")), 800));
				view.setDownloadUrl(asText(release.get("html_url")));
				view.setPublishedAt(asText(release.get("published_at")));
				view.setHasUpdate(latest != null && compareVersion(latest, currentVersion) > 0);

				Map<String, UpdateCheckView.Asset> releaseAssets = new LinkedHashMap<>();
				if (release.get("assets") instanceof List<?> list) {
					for (Object item : list) {
						if (!(item instanceof Map<?, ?> asset)) {
							continue;
						}
						String name = asText(asset.get("name"));
						String assetUrl = asText(asset.get("browser_download_url"));
						if (!StringUtils.hasText(name) || !StringUtils.hasText(assetUrl)) {
							continue;
						}
						String key = name.endsWith(".jar") ? "jar"
								: name.contains("windows") ? "windows"
										: name.contains("linux") ? "linux" : name.contains("docker") ? "docker" : null;
						if (key == null || releaseAssets.containsKey(key)) {
							continue;
						}
						UpdateCheckView.Asset resolved = new UpdateCheckView.Asset();
						resolved.setFile(name);
						resolved.setUrl(assetUrl);
						resolved.setSha256(extractDigestSha256(asText(asset.get("digest"))));
						Object size = asset.get("size");
						resolved.setSize(size instanceof Number number ? number.longValue() : null);
						releaseAssets.put(key, resolved);
					}
				}
				view.setAssets(releaseAssets);

				String manifestUrl = findUpdateManifest(release);
				if (manifestUrl != null) {
					try {
						fillFromUpdateManifest(view, manifestUrl);
					}
					catch (Exception ignored) {
						// update.json 拉取失败时保留 Release assets
					}
				}
			}
		}
		finally {
			if (connection != null) {
				connection.disconnect();
			}
		}
	}

	private static String findUpdateManifest(Map<String, Object> release) {
		Object raw = release.get("assets");
		if (!(raw instanceof List<?> list)) {
			return null;
		}
		for (Object item : list) {
			if (!(item instanceof Map<?, ?> asset)) {
				continue;
			}
			if (!"update.json".equals(asText(asset.get("name")))) {
				continue;
			}
			String url = asText(asset.get("browser_download_url"));
			if (url != null) {
				return url;
			}
		}
		return null;
	}

	private void fillFromUpdateManifest(UpdateCheckView view, String manifestUrl) {
		for (String candidate : UpdateMirrorResolver.manifestUrls(manifestUrl, downloadMirrors, downloadProxy)) {
			try {
				fillFromUpdateManifestOnce(view, candidate);
				return;
			}
			catch (Exception e) {
				log.warn("解析 update.json 失败 url={} error={}", candidate, shortError(e));
			}
		}
	}

	private void fillFromUpdateManifestOnce(UpdateCheckView view, String manifestUrl) throws Exception {
		HttpURLConnection connection = null;
		try {
			connection = OutboundUrlGuard.openSafeConnection(manifestUrl, 5, conn -> {
				conn.setConnectTimeout(5000);
				conn.setReadTimeout(8000);
				conn.setRequestProperty("Accept", "application/json");
				conn.setRequestProperty("User-Agent", "xuri-classroom/" + currentVersion);
			});
			if (connection.getResponseCode() / 100 != 2) {
				throw new IllegalStateException("update.json 返回 HTTP " + connection.getResponseCode());
			}
			try (InputStream input = connection.getInputStream()) {
				Map<String, Object> manifest = objectMapper.readValue(input, new TypeReference<Map<String, Object>>() {
				});
				String version = asText(manifest.get("version"));
				if (StringUtils.hasText(version)) {
					view.setLatestVersion(version);
					view.setHasUpdate(compareVersion(version, currentVersion) > 0);
				}
				view.setChannel(asText(manifest.get("channel")));
				String notes = asText(manifest.get("notes"));
				if (StringUtils.hasText(notes)) {
					view.setNotes(truncate(notes, 800));
				}
				Object raw = manifest.get("assets");
				if (raw instanceof Map<?, ?> map) {
					Map<String, UpdateCheckView.Asset> previous = view.getAssets();
					Map<String, UpdateCheckView.Asset> assets = new LinkedHashMap<>();
					for (Map.Entry<?, ?> entry : map.entrySet()) {
						if (!(entry.getValue() instanceof Map<?, ?> item)) {
							continue;
						}
						String key = String.valueOf(entry.getKey());
						UpdateCheckView.Asset asset = new UpdateCheckView.Asset();
						asset.setFile(asText(item.get("file")));
						asset.setUrl(asText(item.get("url")));
						String manifestSha = asText(item.get("sha256"));
						if (!StringUtils.hasText(manifestSha) && previous != null && previous.get(key) != null) {
							manifestSha = previous.get(key).getSha256();
						}
						asset.setSha256(manifestSha);
						Object size = item.get("size");
						asset.setSize(size instanceof Number number ? number.longValue() : null);
						assets.put(key, asset);
					}
					view.setAssets(assets);
				}
			}
		}
		finally {
			if (connection != null) {
				connection.disconnect();
			}
		}
	}

	private static String shortError(Exception e) {
		String message = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
		return truncate(message, 240);
	}

	static String extractDigestSha256(String digest) {
		if (!StringUtils.hasText(digest)) {
			return null;
		}
		String trimmed = digest.trim();
		if (trimmed.regionMatches(true, 0, "sha256:", 0, 7)) {
			String hex = trimmed.substring(7).trim();
			return hex.matches("^[0-9a-fA-F]{64}$") ? hex.toLowerCase(java.util.Locale.ROOT) : null;
		}
		return trimmed.matches("^[0-9a-fA-F]{64}$") ? trimmed.toLowerCase(java.util.Locale.ROOT) : null;
	}

	private static String asText(Object value) {
		return value == null ? null : String.valueOf(value);
	}

	private static String truncate(String text, int max) {
		if (text == null) {
			return null;
		}
		String trimmed = text.trim();
		return trimmed.length() <= max ? trimmed : trimmed.substring(0, max) + "…";
	}

	private int compareVersion(String left, String right) {
		String[] a = String.valueOf(left).replaceFirst("^[vV]", "").split("\\.");
		String[] b = String.valueOf(right).replaceFirst("^[vV]", "").split("\\.");
		int length = Math.max(a.length, b.length);
		for (int i = 0; i < length; i++) {
			int x = i < a.length ? parseInt(a[i]) : 0;
			int y = i < b.length ? parseInt(b[i]) : 0;
			if (x != y) {
				return Integer.compare(x, y);
			}
		}
		return 0;
	}

	private int parseInt(String value) {
		try {
			return Integer.parseInt(value.replaceAll("[^0-9].*$", ""));
		}
		catch (Exception ignored) {
			return 0;
		}
	}
}
