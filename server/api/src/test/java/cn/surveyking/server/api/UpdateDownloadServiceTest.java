package cn.surveyking.server.api;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import cn.surveyking.server.domain.dto.UpdateCheckView;

class UpdateDownloadServiceTest {

	@Test
	void defaultMirrorsPutHttpsProxiesBeforeDirectGithubWithoutDuplicates() {
		String raw = "https://github.com/Hermannmayer/xuri-classroom/releases/download/v2.12.10/xuri-classroom-2.12.10.jar";
		List<String> urls = UpdateMirrorResolver.assetUrls(raw, "2.12.10", "xuri-classroom-2.12.10.jar", "", "");

		assertTrue(urls.size() >= 2, "应至少包含一条代理与原始直连地址");
		assertEquals(urls.size(), urls.stream().distinct().count(), "候选地址不应重复");
		assertEquals(raw, urls.get(urls.size() - 1), "原始 GitHub 地址应作为末尾兜底");
		for (int i = 0; i < urls.size() - 1; i++) {
			assertTrue(urls.get(i).startsWith("https://"), "代理地址应使用 https: " + urls.get(i));
			assertTrue(urls.get(i).contains(raw), "代理地址应包装原始 URL: " + urls.get(i));
		}
	}

	@Test
	void customMirrorAndDirectOnlyModeWorkAsExpected() {
		String raw = "https://github.com/Hermannmayer/xuri-classroom/releases/download/v2.12.10/xuri-classroom-2.12.10.jar";
		List<String> custom = UpdateMirrorResolver.assetUrls(raw, "2.12.10", "xuri-classroom-2.12.10.jar",
				"https://my-mirror.example.com/{url}\nhttps://backup.example.com", "");
		assertEquals(3, custom.size());
		assertEquals("https://my-mirror.example.com/" + raw, custom.get(0));
		assertEquals("https://backup.example.com/" + raw, custom.get(1));
		assertEquals(raw, custom.get(2));

		List<String> directOnly = UpdateMirrorResolver.assetUrls(raw, "2.12.10", "xuri-classroom-2.12.10.jar", "none",
				"");
		assertEquals(List.of(raw), directOnly);
	}

	@Test
	void extractsSha256FromGithubReleaseAssetDigest() {
		String hex = "e8d6eaba7e49e7a4d1b4adeaa7f8b98c3624f8a45c11b14c9f92ae2e550f6c32";
		assertEquals(hex, SystemUpdateApi.extractDigestSha256("sha256:" + hex));
		assertEquals(hex, SystemUpdateApi.extractDigestSha256("SHA256:" + hex.toUpperCase()));
		assertEquals(hex, SystemUpdateApi.extractDigestSha256(hex));
		assertNull(SystemUpdateApi.extractDigestSha256("md5:123456"));
		assertNull(SystemUpdateApi.extractDigestSha256("sha256:not-a-valid-hash"));
		assertNull(SystemUpdateApi.extractDigestSha256(""));
		assertNull(SystemUpdateApi.extractDigestSha256(null));
	}

	@Test
	void rejectsDownloadImmediatelyWhenSha256IsMissing() {
		UpdateDownloadService service = new UpdateDownloadService();
		UpdateCheckView.Asset asset = new UpdateCheckView.Asset();
		asset.setUrl("https://github.com/Hermannmayer/xuri-classroom/releases/download/v2.12.10/xuri-classroom-2.12.10.jar");
		asset.setSize(112393384L);
		asset.setSha256(null);

		IllegalArgumentException error = assertThrows(IllegalArgumentException.class,
				() -> service.start("2.12.10", asset, null));
		assertTrue(error.getMessage().contains("sha256"));
		assertEquals("idle", service.status().getPhase());
	}

	@Test
	void prunesOldBackupsKeepingLatestTwo(@TempDir Path tempDir) throws Exception {
		Path target = tempDir.resolve("app.jar");
		Files.writeString(target, "current");
		Path b1 = tempDir.resolve("app.jar.bak-1000");
		Path b2 = tempDir.resolve("app.jar.bak-2000");
		Path b3 = tempDir.resolve("app.jar.bak-3000");
		Path b4 = tempDir.resolve("app.jar.bak-4000");
		Files.writeString(b1, "1");
		Files.writeString(b2, "2");
		Files.writeString(b3, "3");
		Files.writeString(b4, "4");

		UpdateDownloadService.pruneOldBackups(target, 2);

		assertFalse(Files.exists(b1));
		assertFalse(Files.exists(b2));
		assertTrue(Files.exists(b3));
		assertTrue(Files.exists(b4));
		assertTrue(Files.exists(target));
	}

	@Test
	void verifyDownloadRejectsNonJarSizeMismatchAndBadSha256(@TempDir Path tempDir) throws Exception {
		UpdateDownloadService service = new UpdateDownloadService();
		Path notJar = tempDir.resolve("bad.jar");
		Files.writeString(notJar, "not-a-zip");
		UpdateCheckView.Asset asset = new UpdateCheckView.Asset();
		asset.setSha256("e8d6eaba7e49e7a4d1b4adeaa7f8b98c3624f8a45c11b14c9f92ae2e550f6c32");

		IllegalStateException e1 = assertThrows(IllegalStateException.class,
				() -> org.springframework.test.util.ReflectionTestUtils.invokeMethod(service, "verifyDownload", asset,
						notJar));
		assertTrue(e1.getMessage().contains("jar"));

		Path fakeJar = tempDir.resolve("fake.jar");
		byte[] bytes = new byte[] { 'P', 'K', 3, 4, 0, 0 };
		Files.write(fakeJar, bytes);
		asset.setSize(999L);
		IllegalStateException e2 = assertThrows(IllegalStateException.class,
				() -> org.springframework.test.util.ReflectionTestUtils.invokeMethod(service, "verifyDownload", asset,
						fakeJar));
		assertTrue(e2.getMessage().contains("大小"));

		asset.setSize((long) bytes.length);
		IllegalStateException e3 = assertThrows(IllegalStateException.class,
				() -> org.springframework.test.util.ReflectionTestUtils.invokeMethod(service, "verifyDownload", asset,
						fakeJar));
		assertTrue(e3.getMessage().contains("sha256"));
	}

}
