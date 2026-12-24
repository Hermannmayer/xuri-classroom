package cn.surveyking.server.api;

import cn.surveyking.server.domain.dto.UpdateCheckView;
import cn.surveyking.server.domain.dto.UpdateDownloadStatus;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** 更新包后台下载、进度、重试与历史文件管理。 */
@Slf4j
@Service
public class UpdateDownloadService {

	@Value("${file-storage.local.root-path:./files}")
	private String fileRootPath;

	@Value("${update.apply-enabled:true}")
	private boolean applyEnabled;

	@Value("${update.apply-jar-path:}")
	private String applyJarPath;

	@Value("${update.download-proxy:}")
	private String downloadProxy;

	@Value("${update.download-mirrors:}")
	private String downloadMirrors;

	private final ExecutorService executor = Executors.newSingleThreadExecutor(runnable -> {
		Thread thread = new Thread(runnable, "update-download");
		thread.setDaemon(true);
		return thread;
	});

	private static final long MAX_DOWNLOAD_BYTES = 512L * 1024L * 1024L;

	private final Object lock = new Object();

	private final Object fileOpLock = new Object();

	private UpdateDownloadStatus status = new UpdateDownloadStatus();

	@PreDestroy
	public void shutdown() {
		executor.shutdownNow();
	}

	public UpdateDownloadStatus start(String version, UpdateCheckView.Asset asset) {
		return start(version, asset, null);
	}

	public UpdateDownloadStatus start(String version, UpdateCheckView.Asset asset, String customMirrors) {
		if (version == null || !version.matches("[0-9A-Za-z._-]+")) {
			throw new IllegalArgumentException("版本号不合法");
		}
		if (asset == null || asset.getUrl() == null || asset.getUrl().isBlank()) {
			throw new IllegalArgumentException("没有可下载的 jar");
		}
		if (asset.getSha256() == null || asset.getSha256().isBlank()) {
			throw new IllegalArgumentException("更新清单缺少 sha256 校验值，无法安全下载安装；请检查 GitHub 网络或配置自建更新清单");
		}
		synchronized (lock) {
			if (running(status)) {
				return copy(status);
			}
			UpdateDownloadStatus next = new UpdateDownloadStatus();
			next.setPhase("downloading");
			next.setVersion(version);
			next.setTotalBytes(asset.getSize());
			next.setAttempt(1);
			next.setMaxAttempts(3);
			next.setStartedAt(System.currentTimeMillis());
			status = next;
			executor.submit(() -> run(version, asset, customMirrors));
			return copy(status);
		}
	}

	public UpdateDownloadStatus status() {
		synchronized (lock) {
			return copy(status);
		}
	}

	public boolean canApply() {
		Path target = resolveTarget();
		if (!applyEnabled || target == null || !Files.isRegularFile(updateDir().resolve("app.jar"))
				|| !Files.isRegularFile(updateDir().resolve("apply.flag"))) {
			return false;
		}
		Path parent = target.getParent();
		return parent != null && Files.isDirectory(parent) && (isWindows() || Files.isWritable(parent));
	}

	public Map<String, Object> apply() {
		synchronized (fileOpLock) {
			synchronized (lock) {
				if (running(status)) {
					throw new IllegalStateException("更新包正在下载或校验中，请稍后再应用");
				}
			}
			if (!canApply()) {
				throw new IllegalStateException("当前部署没有开启应用内安装；请确认程序以发布包运行");
			}
			Path source = updateDir().resolve("app.jar");
			Path flag = updateDir().resolve("apply.flag");
			Path target = resolveTarget();
			try {
				String flagText = Files.readString(flag, StandardCharsets.UTF_8);
				String expected = null;
				for (String line : flagText.split("\\n")) {
					if (line.startsWith("sha256=")) {
						expected = line.substring("sha256=".length()).trim();
					}
				}
				String actual = sha256Of(source);
				if (expected != null && !expected.isBlank() && !expected.equalsIgnoreCase(actual)) {
					throw new IllegalStateException("待安装包的 sha256 校验失败");
				}
				if (isWindows()) {
					return applyWindows(source, flag, target);
				}
				return applyUnix(source, flag, target);
			}
			catch (Exception e) {
				throw new IllegalStateException("应用更新失败：" + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()), e);
			}
		}
	}

	private Map<String, Object> applyUnix(Path source, Path flag, Path target) throws Exception {
		if (Files.isRegularFile(target)) {
			Files.copy(target, target.resolveSibling(target.getFileName() + ".bak-" + System.currentTimeMillis()),
					StandardCopyOption.REPLACE_EXISTING);
			pruneOldBackups(target, 2);
		}
		Path staged = target.resolveSibling(".app.jar.new");
		Files.copy(source, staged, StandardCopyOption.REPLACE_EXISTING);
		try {
			Files.move(staged, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
		}
		catch (java.nio.file.AtomicMoveNotSupportedException atomicEx) {
			try {
				Files.move(staged, target, StandardCopyOption.REPLACE_EXISTING);
			}
			catch (Exception moveError) {
				Files.copy(staged, target, StandardCopyOption.REPLACE_EXISTING);
				Files.deleteIfExists(staged);
			}
		}
		catch (Exception moveError) {
			Files.copy(staged, target, StandardCopyOption.REPLACE_EXISTING);
			Files.deleteIfExists(staged);
		}
		Files.deleteIfExists(flag);
		Files.deleteIfExists(source);
		scheduleExit();
		Map<String, Object> result = new LinkedHashMap<>();
		result.put("phase", "restarting");
		result.put("message", "更新包已替换，服务正在重启");
		return result;
	}

	private Map<String, Object> applyWindows(Path source, Path flag, Path target) throws Exception {
		Path root = target.getParent() == null ? null : target.getParent().getParent();
		if (root == null || !Files.isRegularFile(root.resolve("start.cmd"))) {
			throw new IllegalStateException("找不到 Windows 启动脚本 start.cmd");
		}
		Path helper = updateDir().resolve("apply-update.cmd");
		Path log = updateDir().resolve("apply-update.log");
		String timestamp = String.valueOf(System.currentTimeMillis());
		String safeTarget = escapeCmdPath(target);
		String safeSource = escapeCmdPath(source);
		String safeFlag = escapeCmdPath(flag);
		String safeLog = escapeCmdPath(log);
		String safeStart = escapeCmdPath(root.resolve("start.cmd"));
		String script = "@echo off\r\n"
				+ "chcp 65001 >nul\r\n"
				+ "set /a tries=0\r\n"
				+ ":wait_copy\r\n"
				+ "timeout /t 2 /nobreak >nul\r\n"
				+ "if exist \"" + safeTarget + "\" copy /Y \"" + safeTarget + "\" \"" + safeTarget + ".bak-" + timestamp + "\" >>\"" + safeLog + "\" 2>&1\r\n"
				+ "copy /Y \"" + safeSource + "\" \"" + safeTarget + "\" >>\"" + safeLog + "\" 2>&1\r\n"
				+ "if errorlevel 1 (\r\n"
				+ "  set /a tries+=1\r\n"
				+ "  if %tries% LSS 15 goto :wait_copy\r\n"
				+ "  exit /b 1\r\n"
				+ ")\r\n"
				+ "del /Q \"" + safeSource + "\" >nul 2>&1\r\n"
				+ "del /Q \"" + safeFlag + "\" >nul 2>&1\r\n"
				+ "start \"\" \"" + safeStart + "\" --no-browser\r\n";
		Files.writeString(helper, script, StandardCharsets.UTF_8);
		new ProcessBuilder("cmd.exe", "/c", "start", "", helper.toString()).start();
		scheduleExit();
		Map<String, Object> result = new LinkedHashMap<>();
		result.put("phase", "restarting");
		result.put("message", "更新包已交给 Windows 更新器，服务正在重启");
		return result;
	}

	private void scheduleExit() {
		Thread restart = new Thread(() -> {
			try {
				Thread.sleep(1200);
			}
			catch (InterruptedException ignored) {
				Thread.currentThread().interrupt();
			}
			System.exit(0);
		}, "update-apply");
		restart.setDaemon(false);
		restart.start();
	}

	private Path resolveTarget() {
		if (applyJarPath != null && !applyJarPath.isBlank()) {
			return Paths.get(applyJarPath).toAbsolutePath().normalize();
		}
		String classPath = System.getProperty("java.class.path", "");
		for (String entry : classPath.split(File.pathSeparator)) {
			try {
				Path path = Paths.get(entry).toAbsolutePath().normalize();
				if (entry.endsWith(".jar") && Files.isRegularFile(path)) {
					return path;
				}
			}
			catch (Exception ignored) {
				// 非文件 classpath 条目跳过
			}
		}
		return null;
	}

	private boolean isWindows() {
		return System.getProperty("os.name", "").toLowerCase().contains("win");
	}

	public List<Map<String, Object>> history() {
		Path dir = downloadsDir();
		List<Map<String, Object>> items = new ArrayList<>();
		if (!Files.isDirectory(dir)) {
			return items;
		}
		try (var stream = Files.list(dir)) {
			stream.filter((path) -> path.getFileName().toString().endsWith(".jar")).forEach((path) -> {
				try {
					String file = path.getFileName().toString();
					Map<String, Object> item = new LinkedHashMap<>();
					item.put("version", file.substring(0, file.length() - 4));
					item.put("size", Files.size(path));
					item.put("downloadedAt", Files.getLastModifiedTime(path).toMillis());
					items.add(item);
				}
				catch (Exception e) {
					log.warn("读取下载记录失败 file={}", path, e);
				}
			});
		}
		catch (Exception e) {
			log.warn("读取下载记录失败", e);
		}
		items.sort(Comparator.comparingLong((Map<String, Object> item) -> ((Number) item.get("downloadedAt")).longValue())
				.reversed());
		return items;
	}

	public void delete(String version) {
		if (version == null || !version.matches("[0-9A-Za-z._-]+")) {
			throw new IllegalArgumentException("版本号不合法");
		}
		synchronized (fileOpLock) {
			try {
				Files.deleteIfExists(downloadsDir().resolve(version + ".jar"));
				Path flag = updateDir().resolve("apply.flag");
				if (Files.isRegularFile(flag) && flagMatchesVersion(flag, version)) {
					Files.deleteIfExists(updateDir().resolve("app.jar"));
					Files.deleteIfExists(flag);
				}
			}
			catch (Exception e) {
				throw new IllegalStateException("删除下载记录失败：" + e.getMessage(), e);
			}
		}
	}

	private static boolean flagMatchesVersion(Path flag, String version) throws Exception {
		String expected = "version=" + version;
		for (String line : Files.readString(flag, StandardCharsets.UTF_8).split("\\R")) {
			if (expected.equals(line.trim())) {
				return true;
			}
		}
		return false;
	}

	private static String escapeCmdPath(Path path) {
		String raw = path.toAbsolutePath().normalize().toString();
		if (raw.indexOf('"') >= 0 || raw.indexOf('\r') >= 0 || raw.indexOf('\n') >= 0) {
			throw new IllegalStateException("更新路径包含非法字符");
		}
		return raw.replace("%", "%%").replace("&", "^&");
	}

	public void clear() {
		synchronized (fileOpLock) {
			synchronized (lock) {
				if (running(status)) {
					throw new IllegalStateException("更新包正在下载中，请稍后再清理");
				}
			}
			try {
				Path downloads = downloadsDir();
				if (Files.isDirectory(downloads)) {
					try (var stream = Files.list(downloads)) {
						stream.forEach((path) -> {
							try {
								Files.deleteIfExists(path);
							}
							catch (Exception e) {
								log.warn("删除更新包失败 file={}", path, e);
							}
						});
					}
				}
				Files.deleteIfExists(updateDir().resolve("app.jar"));
				Files.deleteIfExists(updateDir().resolve("apply.flag"));
			}
			catch (Exception e) {
				throw new IllegalStateException("清理下载记录失败：" + e.getMessage(), e);
			}
		}
	}

	private static final class NonRetryableDownloadException extends IllegalStateException {

		NonRetryableDownloadException(String message) {
			super(message);
		}

		NonRetryableDownloadException(String message, Throwable cause) {
			super(message, cause);
		}

	}

	static void pruneOldBackups(Path target, int keepLatest) {
		Path parent = target == null ? null : target.getParent();
		if (parent == null || !Files.isDirectory(parent) || keepLatest < 0) {
			return;
		}
		String prefix = target.getFileName().toString() + ".bak-";
		try (var stream = Files.list(parent)) {
			List<Path> backups = stream
					.filter(p -> Files.isRegularFile(p) && p.getFileName().toString().startsWith(prefix))
					.sorted(Comparator.comparing((Path p) -> p.getFileName().toString()).reversed())
					.toList();
			for (int i = keepLatest; i < backups.size(); i++) {
				try {
					Files.deleteIfExists(backups.get(i));
				}
				catch (Exception ignored) {
					// 单个旧备份删除失败不影响主流程
				}
			}
		}
		catch (Exception ignored) {
			// 忽略旧备份扫描异常
		}
	}

	private void run(String version, UpdateCheckView.Asset asset, String customMirrors) {
		Path dir = updateDir();
		Path temp = dir.resolve("app.jar.part");
		Path history = downloadsDir().resolve(version + ".jar");
		String effectiveMirrors = customMirrors != null && !customMirrors.isBlank() ? customMirrors : downloadMirrors;
		List<String> candidates = UpdateMirrorResolver.assetUrls(asset.getUrl(), version, asset.getFile(),
				effectiveMirrors, downloadProxy);
		if (candidates.isEmpty()) {
			synchronized (lock) {
				status.setPhase("failed");
				status.setError("没有可用的下载地址");
				status.setFinishedAt(System.currentTimeMillis());
			}
			return;
		}
		try {
			Files.createDirectories(downloadsDir());
			String lastError = "下载失败";
			String verifiedSha256 = null;
			String successSource = null;
			for (int attempt = 1; attempt <= 3 && verifiedSha256 == null; attempt++) {
				beginAttempt(attempt);
				if (attempt > 1) {
					Thread.sleep(2000L * (attempt - 1));
				}
				for (String candidate : candidates) {
					String sourceLabel = UpdateMirrorResolver.label(candidate);
					synchronized (lock) {
						status.setPhase("downloading");
						status.setSource(sourceLabel);
						status.setDownloadedBytes(0);
						status.setPercent(0);
						status.setBytesPerSecond(0);
					}
					try {
						long started = System.currentTimeMillis();
						download(candidate, temp, started);
						synchronized (lock) {
							status.setPhase("verifying");
							status.setPercent(100);
						}
						verifiedSha256 = verifyDownload(asset, temp);
						successSource = sourceLabel;
						break;
					}
					catch (NonRetryableDownloadException fatal) {
						Files.deleteIfExists(temp);
						throw fatal;
					}
					catch (Exception e) {
						lastError = sourceLabel + "：" + shortError(e);
						Files.deleteIfExists(temp);
						synchronized (lock) {
							status.setError(lastError);
							status.setPhase("retrying");
						}
						log.warn("更新包线路失败 version={} attempt={} source={} error={}", version, attempt,
								sourceLabel, shortError(e));
					}
				}
			}
			if (verifiedSha256 == null) {
				synchronized (lock) {
					status.setPhase("failed");
					status.setError(lastError);
					status.setFinishedAt(System.currentTimeMillis());
				}
				return;
			}
			// 校验通过后单独落盘：本地权限或空间不足不再触发删除并重下全部镜像
			Files.move(temp, history, StandardCopyOption.REPLACE_EXISTING);
			Path app = dir.resolve("app.jar");
			Files.deleteIfExists(app);
			try {
				Files.createLink(app, history);
			}
			catch (Exception linkError) {
				Files.copy(history, app, StandardCopyOption.REPLACE_EXISTING);
			}
			Files.writeString(dir.resolve("apply.flag"),
					"version=" + version + "\nsha256=" + verifiedSha256 + "\n", StandardCharsets.UTF_8);
			synchronized (lock) {
				status.setPhase("done");
				status.setPercent(100);
				status.setError(null);
				status.setVerified(true);
				status.setFile(history.toString());
				status.setFinishedAt(System.currentTimeMillis());
			}
			log.info("更新包下载完成 version={} size={} sha256={} source={}", version,
					Files.size(history), verifiedSha256, successSource);
		}
		catch (Exception e) {
			synchronized (lock) {
				status.setPhase("failed");
				status.setError(shortError(e));
				status.setFinishedAt(System.currentTimeMillis());
			}
		}
	}

	private void beginAttempt(int attempt) {
		synchronized (lock) {
			status.setAttempt(attempt);
			status.setDownloadedBytes(0);
			status.setPercent(0);
			status.setBytesPerSecond(0);
			if (attempt == 1) {
				status.setError(null);
			}
			status.setPhase(attempt == 1 ? "downloading" : "retrying");
		}
	}

	private String verifyDownload(UpdateCheckView.Asset asset, Path file) throws Exception {
		long size = Files.size(file);
		if (asset.getSize() != null && asset.getSize() > 0 && size != asset.getSize()) {
			throw new IllegalStateException("文件大小不符：" + size + "/" + asset.getSize());
		}
		if (!isJar(file)) {
			throw new IllegalStateException("下载内容不是 jar");
		}
		String expected = asset.getSha256();
		if (expected == null || expected.isBlank()) {
			throw new NonRetryableDownloadException("更新清单缺少 sha256 校验值，已拒绝安装");
		}
		String actual = sha256Of(file);
		if (!expected.trim().equalsIgnoreCase(actual)) {
			throw new IllegalStateException("sha256 校验失败");
		}
		return actual;
	}

	private boolean isJar(Path file) throws Exception {
		try (InputStream input = Files.newInputStream(file)) {
			return input.read() == 'P' && input.read() == 'K';
		}
	}

	private String shortError(Exception e) {
		String message = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
		return message.length() > 240 ? message.substring(0, 240) : message;
	}

	private void download(String url, Path target, long started) throws Exception {
		long downloaded = 0;
		long expectedTotal = -1;
		for (int segment = 0; segment <= 2; segment++) {
			final long resumeOffset = downloaded;
			HttpURLConnection connection = cn.surveyking.server.core.uitls.OutboundUrlGuard.openSafeConnection(url, 5,
					conn -> {
						conn.setConnectTimeout(10000);
						conn.setReadTimeout(60000);
						conn.setRequestProperty("User-Agent", "xuri-classroom/update");
						if (resumeOffset > 0) {
							conn.setRequestProperty("Range", "bytes=" + resumeOffset + "-");
						}
					});
			try {
				int code = connection.getResponseCode();
				boolean appending = false;
				if (resumeOffset > 0 && code == 206) {
					String contentRange = connection.getHeaderField("Content-Range");
					if (contentRange == null || !contentRange.startsWith("bytes " + resumeOffset + "-")) {
						throw new IllegalStateException("断点续传 Content-Range 不匹配：" + contentRange);
					}
					appending = true;
				}
				else if (code == 200) {
					downloaded = 0;
					long total = connection.getContentLengthLong();
					if (total > MAX_DOWNLOAD_BYTES) {
						throw new IllegalStateException("更新包大小超过上限（512MB）");
					}
					if (total > 0) {
						expectedTotal = total;
						synchronized (lock) {
							status.setTotalBytes(total);
						}
					}
				}
				else {
					throw new IllegalStateException("下载返回 HTTP " + code);
				}

				StandardOpenOption[] openOptions = appending
						? new StandardOpenOption[] { StandardOpenOption.CREATE, StandardOpenOption.APPEND }
						: new StandardOpenOption[] { StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING };
				try (InputStream input = connection.getInputStream();
						OutputStream output = Files.newOutputStream(target, openOptions)) {
					byte[] buffer = new byte[64 * 1024];
					int read;
					while ((read = input.read(buffer)) > 0) {
						downloaded += read;
						if (downloaded > MAX_DOWNLOAD_BYTES) {
							throw new IllegalStateException("更新包大小超过上限（512MB）");
						}
						output.write(buffer, 0, read);
						long elapsed = Math.max(1, System.currentTimeMillis() - started);
						synchronized (lock) {
							status.setDownloadedBytes(downloaded);
							status.setBytesPerSecond(downloaded * 1000 / elapsed);
							Long knownTotal = status.getTotalBytes();
							status.setPercent(knownTotal == null || knownTotal <= 0 ? -1
									: (int) Math.min(100, downloaded * 100 / knownTotal));
						}
					}
				}
				catch (java.io.IOException ioEx) {
					if (downloaded > 0 && expectedTotal > 0 && downloaded < expectedTotal && segment < 2) {
						log.warn("更新包下载中断，尝试同线路断点续传 downloaded={}/{} error={}", downloaded, expectedTotal,
								shortError(ioEx));
						continue;
					}
					throw ioEx;
				}
			}
			finally {
				connection.disconnect();
			}
			if (expectedTotal <= 0 || downloaded >= expectedTotal) {
				break;
			}
			if (segment == 2) {
				throw new IllegalStateException("下载不完整：" + downloaded + "/" + expectedTotal);
			}
		}
	}

	private boolean running(UpdateDownloadStatus value) {
		return "downloading".equals(value.getPhase()) || "retrying".equals(value.getPhase())
				|| "verifying".equals(value.getPhase());
	}

	private UpdateDownloadStatus copy(UpdateDownloadStatus source) {
		UpdateDownloadStatus result = new UpdateDownloadStatus();
		result.setPhase(source.getPhase());
		result.setVersion(source.getVersion());
		result.setDownloadedBytes(source.getDownloadedBytes());
		result.setTotalBytes(source.getTotalBytes());
		result.setPercent(source.getPercent());
		result.setBytesPerSecond(source.getBytesPerSecond());
		result.setAttempt(source.getAttempt());
		result.setMaxAttempts(source.getMaxAttempts());
		result.setSource(source.getSource());
		result.setVerified(source.isVerified());
		result.setError(source.getError());
		result.setFile(source.getFile());
		result.setStartedAt(source.getStartedAt());
		result.setFinishedAt(source.getFinishedAt());
		return result;
	}

	private Path updateDir() {
		return Paths.get(fileRootPath, "update").toAbsolutePath().normalize();
	}

	private Path downloadsDir() {
		return updateDir().resolve("downloads");
	}

	private String sha256Of(Path file) throws Exception {
		MessageDigest digest = MessageDigest.getInstance("SHA-256");
		try (InputStream input = Files.newInputStream(file)) {
			byte[] buffer = new byte[64 * 1024];
			int read;
			while ((read = input.read(buffer)) > 0) {
				digest.update(buffer, 0, read);
			}
		}
		return HexFormat.of().formatHex(digest.digest());
	}
}
