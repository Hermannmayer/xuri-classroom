/**
 * 启动时将 classpath 内嵌前端静态资源可选同步到外部 Nginx 目录。
 */
package cn.surveyking.server.api;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.core.io.support.ResourcePatternResolver;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

@Slf4j
@Component
public class SpaStaticSyncRunner implements ApplicationRunner {

	private static final Pattern APP_BUILD_PATTERN = Pattern
			.compile("<meta\\s+name=\"app-build\"\\s+content=\"([^\"]+)\"");

	private static final String SYNCED_MARKER_FILE = ".app-build-synced";

	private static final Duration ASSET_RETENTION = Duration.ofDays(7);

	private final String webSyncDir;

	private final String version;

	private final ResourcePatternResolver resourceResolver;

	private final Clock clock;

	/**
	 * 构造默认静态资源同步执行器。
	 */
	@Autowired
	public SpaStaticSyncRunner(@Value("${update.web-sync-dir:}") String webSyncDir,
			@Value("${version:}") String version) {
		this(webSyncDir, version, new PathMatchingResourcePatternResolver(), Clock.systemUTC());
	}

	/**
	 * 构造可注入资源解析器与时钟的静态资源同步执行器，用于单元测试。
	 *
	 * @param webSyncDir 外部静态资源同步目录
	 * @param version 应用版本号
	 * @param resourceResolver 类路径资源解析器
	 * @param clock 时钟源
	 */
	SpaStaticSyncRunner(String webSyncDir, String version, ResourcePatternResolver resourceResolver, Clock clock) {
		this.webSyncDir = webSyncDir;
		this.version = version;
		this.resourceResolver = resourceResolver;
		this.clock = clock;
	}

	/**
	 * 应用启动完成后执行内嵌前端同步，任何异常仅记录警告日志而不阻断启动。
	 *
	 * @param args 启动参数
	 */
	@Override
	public void run(ApplicationArguments args) {
		try {
			sync();
		}
		catch (Exception e) {
			log.warn("同步内嵌前端静态资源失败 dir={}: {}", webSyncDir, e.getMessage(), e);
		}
	}

	/**
	 * 执行内嵌前端资源同步，并在存在旧资源时清理超期资产。
	 *
	 * @throws IOException 文件或资源读写失败时抛出
	 */
	void sync() throws IOException {
		if (webSyncDir == null || webSyncDir.isBlank()) {
			return;
		}
		Resource indexResource = resourceResolver.getResource("classpath:static/index.html");
		if (!indexResource.exists() || !indexResource.isReadable()) {
			return;
		}
		String indexHtml;
		try (InputStream in = indexResource.getInputStream()) {
			indexHtml = new String(in.readAllBytes(), StandardCharsets.UTF_8);
		}
		String buildId = extractBuildId(indexHtml);
		Path targetRoot = Paths.get(webSyncDir.trim()).toAbsolutePath().normalize();
		Files.createDirectories(targetRoot);

		Path markerPath = targetRoot.resolve(SYNCED_MARKER_FILE);
		if (!buildId.isEmpty() && Files.isRegularFile(markerPath)) {
			String syncedBuild = Files.readString(markerPath, StandardCharsets.UTF_8).trim();
			if (buildId.equals(syncedBuild)) {
				return;
			}
		}

		Resource[] resources = resourceResolver.getResources("classpath*:static/**");
		List<StaticEntry> nonIndexEntries = new ArrayList<>();
		StaticEntry indexEntry = null;
		for (Resource resource : resources) {
			String relativePath = extractRelativeStaticPath(resource);
			if (relativePath == null) {
				continue;
			}
			Path destPath = resolveSafePath(targetRoot, relativePath);
			if (relativePath.equals("index.html")) {
				indexEntry = new StaticEntry(relativePath, resource, destPath);
			}
			else {
				nonIndexEntries.add(new StaticEntry(relativePath, resource, destPath));
			}
		}

		Set<Path> syncedFiles = new HashSet<>();
		for (StaticEntry entry : nonIndexEntries) {
			atomicWriteResource(entry.resource(), entry.destPath());
			syncedFiles.add(entry.destPath());
		}
		if (indexEntry != null) {
			atomicWriteResource(indexEntry.resource(), indexEntry.destPath());
			syncedFiles.add(indexEntry.destPath());
		}
		else {
			atomicWriteBytes(indexHtml.getBytes(StandardCharsets.UTF_8), resolveSafePath(targetRoot, "index.html"));
		}
		if (!buildId.isEmpty()) {
			atomicWriteBytes(buildId.getBytes(StandardCharsets.UTF_8), markerPath);
		}
		cleanupOldAssets(targetRoot.resolve("assets"), syncedFiles);
	}

	/**
	 * 从 index.html 中提取 app-build 元信息，缺省回退应用版本号。
	 *
	 * @param indexHtml 入口 HTML 内容
	 * @return 构建标识
	 */
	String extractBuildId(String indexHtml) {
		if (indexHtml != null) {
			Matcher matcher = APP_BUILD_PATTERN.matcher(indexHtml);
			if (matcher.find()) {
				String value = matcher.group(1).trim();
				if (!value.isEmpty()) {
					return value;
				}
			}
		}
		return version == null ? "" : version.trim();
	}

	/**
	 * 从类路径资源 URL 提取相对于 static/ 的路径，目录或不可读资源返回 null。
	 *
	 * @param resource 类路径资源
	 * @return 相对路径或 null
	 * @throws IOException 读取资源 URL 失败时抛出
	 */
	private String extractRelativeStaticPath(Resource resource) throws IOException {
		if (!resource.exists() || !resource.isReadable()) {
			return null;
		}
		String url = resource.getURL().toString().replace('\\', '/');
		if (url.endsWith("/")) {
			return null;
		}
		int marker = url.lastIndexOf("/static/");
		if (marker < 0) {
			return null;
		}
		String relative = url.substring(marker + "/static/".length());
		if (relative.isEmpty()) {
			return null;
		}
		return relative;
	}

	/**
	 * 校验并解析相对路径，拦截路径遍历与越界写入。
	 *
	 * @param targetRoot 目标根目录
	 * @param relativePath 相对路径
	 * @return 规范化后的目标路径
	 */
	static Path resolveSafePath(Path targetRoot, String relativePath) {
		if (relativePath == null || relativePath.isEmpty()) {
			throw new IllegalArgumentException("静态资源路径不能为空");
		}
		String normalized = relativePath.replace('\\', '/');
		if (normalized.startsWith("/") || normalized.contains("\0") || normalized.contains(":")) {
			throw new IllegalArgumentException("非法静态资源路径: " + relativePath);
		}
		String[] segments = normalized.split("/");
		for (String segment : segments) {
			if (segment.isEmpty() || ".".equals(segment) || "..".equals(segment)) {
				throw new IllegalArgumentException("检测到静态资源路径遍历: " + relativePath);
			}
		}
		Path resolved = targetRoot.resolve(normalized).normalize();
		if (!resolved.startsWith(targetRoot) || resolved.equals(targetRoot)) {
			throw new IllegalArgumentException("静态资源路径越界: " + relativePath);
		}
		return resolved;
	}

	/**
	 * 通过同目录临时文件原子替换目标文件。
	 *
	 * @param resource 源资源
	 * @param destPath 目标路径
	 * @throws IOException 读写或移动失败时抛出
	 */
	private void atomicWriteResource(Resource resource, Path destPath) throws IOException {
		Path parent = destPath.getParent();
		Files.createDirectories(parent);
		Path tempFile = Files.createTempFile(parent, ".sync-", ".tmp");
		try {
			try (InputStream in = resource.getInputStream()) {
				Files.copy(in, tempFile, StandardCopyOption.REPLACE_EXISTING);
			}
			moveAtomically(tempFile, destPath);
		}
		finally {
			Files.deleteIfExists(tempFile);
		}
	}

	/**
	 * 通过同目录临时文件原子写入字节数组。
	 *
	 * @param content 文件内容
	 * @param destPath 目标路径
	 * @throws IOException 读写或移动失败时抛出
	 */
	private void atomicWriteBytes(byte[] content, Path destPath) throws IOException {
		Path parent = destPath.getParent();
		Files.createDirectories(parent);
		Path tempFile = Files.createTempFile(parent, ".sync-", ".tmp");
		try {
			Files.write(tempFile, content);
			moveAtomically(tempFile, destPath);
		}
		finally {
			Files.deleteIfExists(tempFile);
		}
	}

	private void moveAtomically(Path source, Path target) throws IOException {
		try {
			Files.move(source, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
		}
		catch (AtomicMoveNotSupportedException ignored) {
			Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
		}
	}

	/**
	 * 清理超过 7 天且不在本次同步清单中的旧构建资产。
	 *
	 * @param assetsDir 资产目录
	 * @param syncedFiles 本次同步的文件集合
	 */
	private void cleanupOldAssets(Path assetsDir, Set<Path> syncedFiles) {
		if (!Files.isDirectory(assetsDir)) {
			return;
		}
		Instant cutoff = clock.instant().minus(ASSET_RETENTION);
		try (Stream<Path> walk = Files.walk(assetsDir)) {
			walk.filter(Files::isRegularFile).forEach(file -> {
				Path normalized = file.toAbsolutePath().normalize();
				if (syncedFiles.contains(normalized)) {
					return;
				}
				try {
					if (Files.getLastModifiedTime(normalized).toInstant().isBefore(cutoff)) {
						Files.deleteIfExists(normalized);
					}
				}
				catch (IOException e) {
					log.warn("清理旧前端资源失败 file={}: {}", normalized, e.getMessage());
				}
			});
		}
		catch (IOException e) {
			log.warn("扫描旧前端资源目录失败 dir={}: {}", assetsDir, e.getMessage());
		}
	}

	private record StaticEntry(String relativePath, Resource resource, Path destPath) {
	}

}
