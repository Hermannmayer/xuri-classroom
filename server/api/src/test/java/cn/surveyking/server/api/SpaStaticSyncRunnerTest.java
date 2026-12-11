/**
 * 验证 SpaStaticSyncRunner 的跳过、首次同步、幂等、更新覆盖与路径遍历拦截行为。
 */
package cn.surveyking.server.api;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.ResourcePatternResolver;

import java.io.IOException;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SpaStaticSyncRunnerTest {

	private static final Instant NOW = Instant.parse("2026-12-11T10:00:00Z");

	@TempDir
	Path tempDir;

	@Test
	void skipsWhenWebSyncDirIsBlank() throws IOException {
		Path targetDir = tempDir.resolve("web-empty");
		Files.createDirectories(targetDir);
		Files.writeString(targetDir.resolve("existing.txt"), "keep", StandardCharsets.UTF_8);

		ResourcePatternResolver resolver = stubResolver(Map.of(
				"index.html", htmlWithBuild("2.9.4.abc1234"),
				"assets/app.js", "console.log('v1');"));

		SpaStaticSyncRunner runner = new SpaStaticSyncRunner("   ", "2.9.4", resolver, Clock.fixed(NOW, ZoneOffset.UTC));
		runner.sync();

		assertTrue(Files.exists(targetDir.resolve("existing.txt")));
		assertFalse(Files.exists(targetDir.resolve("index.html")));
		assertFalse(Files.exists(targetDir.resolve(".app-build-synced")));
	}

	@Test
	void syncsFilesOnFirstRunAndCleansExpiredOldAssets() throws IOException {
		Path targetDir = tempDir.resolve("web-first");
		Path oldAsset = targetDir.resolve("assets/old-expired.js");
		Path recentAsset = targetDir.resolve("assets/recent-keep.js");
		Files.createDirectories(oldAsset.getParent());
		Files.writeString(oldAsset, "old", StandardCharsets.UTF_8);
		Files.writeString(recentAsset, "recent", StandardCharsets.UTF_8);
		Files.setLastModifiedTime(oldAsset, FileTime.from(NOW.minusSeconds(8L * 24 * 3600)));
		Files.setLastModifiedTime(recentAsset, FileTime.from(NOW.minusSeconds(2L * 24 * 3600)));

		ResourcePatternResolver resolver = stubResolver(Map.of(
				"assets/app-111.js", "console.log('111');",
				"index.html", htmlWithBuild("2.9.4.abc1234")));

		SpaStaticSyncRunner runner = new SpaStaticSyncRunner(targetDir.toString(), "2.9.4", resolver,
				Clock.fixed(NOW, ZoneOffset.UTC));
		runner.sync();

		assertEquals("2.9.4.abc1234", Files.readString(targetDir.resolve(".app-build-synced")));
		assertEquals("console.log('111');", Files.readString(targetDir.resolve("assets/app-111.js")));
		assertTrue(Files.readString(targetDir.resolve("index.html")).contains("2.9.4.abc1234"));
		assertFalse(Files.exists(oldAsset));
		assertTrue(Files.exists(recentAsset));
	}

	@Test
	void skipsIdempotentlyWhenBuildIdMatches() throws IOException {
		Path targetDir = tempDir.resolve("web-idempotent");
		Files.createDirectories(targetDir);
		Files.writeString(targetDir.resolve(".app-build-synced"), "2.9.4.abc1234", StandardCharsets.UTF_8);
		Files.writeString(targetDir.resolve("index.html"), "sentinel-html", StandardCharsets.UTF_8);

		ResourcePatternResolver resolver = stubResolver(Map.of(
				"index.html", htmlWithBuild("2.9.4.abc1234"),
				"assets/new.js", "console.log('new');"));

		SpaStaticSyncRunner runner = new SpaStaticSyncRunner(targetDir.toString(), "2.9.4", resolver,
				Clock.fixed(NOW, ZoneOffset.UTC));
		runner.sync();

		assertEquals("sentinel-html", Files.readString(targetDir.resolve("index.html")));
		assertFalse(Files.exists(targetDir.resolve("assets/new.js")));
	}

	@Test
	void overwritesWhenBuildIdChanges() throws IOException {
		Path targetDir = tempDir.resolve("web-upgrade");
		Files.createDirectories(targetDir);
		Files.writeString(targetDir.resolve(".app-build-synced"), "2.9.3.oldhash", StandardCharsets.UTF_8);
		Files.writeString(targetDir.resolve("index.html"), htmlWithBuild("2.9.3.oldhash"), StandardCharsets.UTF_8);

		ResourcePatternResolver resolver = stubResolver(Map.of(
				"assets/app-222.js", "console.log('222');",
				"index.html", htmlWithBuild("2.9.4.newhash")));

		SpaStaticSyncRunner runner = new SpaStaticSyncRunner(targetDir.toString(), "2.9.4", resolver,
				Clock.fixed(NOW, ZoneOffset.UTC));
		runner.sync();

		assertEquals("2.9.4.newhash", Files.readString(targetDir.resolve(".app-build-synced")));
		assertTrue(Files.readString(targetDir.resolve("index.html")).contains("2.9.4.newhash"));
		assertEquals("console.log('222');", Files.readString(targetDir.resolve("assets/app-222.js")));
	}

	@Test
	void blocksPathTraversalAndNeverBreaksStartup() throws IOException {
		Path parentDir = tempDir.resolve("sandbox");
		Path targetDir = parentDir.resolve("web");
		Files.createDirectories(targetDir);

		Map<String, String> files = new LinkedHashMap<>();
		files.put("index.html", htmlWithBuild("2.9.4.badpath"));
		files.put("../evil.txt", "pwned");

		ResourcePatternResolver resolver = stubResolver(files);
		SpaStaticSyncRunner runner = new SpaStaticSyncRunner(targetDir.toString(), "2.9.4", resolver,
				Clock.fixed(NOW, ZoneOffset.UTC));

		assertThrows(IllegalArgumentException.class, runner::sync);
		runner.run(new DefaultApplicationArguments());
		assertFalse(Files.exists(parentDir.resolve("evil.txt")));
	}

	private static String htmlWithBuild(String buildId) {
		return "<html><head><meta name=\"app-version\" content=\"2.9.4\" /><meta name=\"app-build\" content=\""
				+ buildId + "\" /></head><body>ok</body></html>";
	}

	private static ResourcePatternResolver stubResolver(Map<String, String> staticFiles) {
		Map<String, Resource> resourceMap = new LinkedHashMap<>();
		for (Map.Entry<String, String> entry : staticFiles.entrySet()) {
			String rel = entry.getKey();
			byte[] bytes = entry.getValue().getBytes(StandardCharsets.UTF_8);
			resourceMap.put(rel, new ByteArrayResource(bytes) {
				@Override
				public URL getURL() throws IOException {
					return URI.create("file:/classpath-root/static/" + rel).toURL();
				}
			});
		}

		return new ResourcePatternResolver() {
			@Override
			public Resource[] getResources(String locationPattern) {
				if ("classpath*:static/**".equals(locationPattern)) {
					return resourceMap.values().toArray(new Resource[0]);
				}
				return new Resource[0];
			}

			@Override
			public Resource getResource(String location) {
				if (location.startsWith("classpath:static/")) {
					String key = location.substring("classpath:static/".length());
					Resource found = resourceMap.get(key);
					if (found != null) {
						return found;
					}
				}
				return new ByteArrayResource(new byte[0]) {
					@Override
					public boolean exists() {
						return false;
					}
				};
			}

			@Override
			public ClassLoader getClassLoader() {
				return SpaStaticSyncRunnerTest.class.getClassLoader();
			}
		};
	}

}
