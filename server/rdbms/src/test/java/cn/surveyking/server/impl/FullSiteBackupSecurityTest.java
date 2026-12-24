package cn.surveyking.server.impl;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 验证 FullSiteBackupService 解压阶段的 Zip Slip 路径穿越、未知文件与缺失清单拦截。 */
class FullSiteBackupSecurityTest {

	@Test
	void rejectsZipSlipUnknownEntriesAndMissingManifest(@TempDir Path tempDir) throws Exception {
		FullSiteBackupService service = new FullSiteBackupService(null);
		ReflectionTestUtils.setField(service, "maxBackupSize", 10L * 1024 * 1024);
		Method extract = FullSiteBackupService.class.getDeclaredMethod("extract",
				org.springframework.web.multipart.MultipartFile.class, Path.class);
		extract.setAccessible(true);

		Map<String, byte[]> traversal = new LinkedHashMap<>();
		traversal.put("manifest.json", "{}".getBytes(StandardCharsets.UTF_8));
		traversal.put("database.sql", "SELECT 1;".getBytes(StandardCharsets.UTF_8));
		traversal.put("files/../../evil.txt", "boom".getBytes(StandardCharsets.UTF_8));
		Throwable slip = assertThrows(InvocationTargetException.class,
				() -> extract.invoke(service,
						new MockMultipartFile("file", "b.zip", "application/zip", zip(traversal)),
						tempDir.resolve("t1")))
			.getCause();
		assertTrue(slip instanceof IOException && slip.getMessage().contains("非法路径"), String.valueOf(slip));

		Map<String, byte[]> unknown = new LinkedHashMap<>();
		unknown.put("manifest.json", "{}".getBytes(StandardCharsets.UTF_8));
		unknown.put("database.sql", "SELECT 1;".getBytes(StandardCharsets.UTF_8));
		unknown.put("extra.sh", "echo hi".getBytes(StandardCharsets.UTF_8));
		Throwable unk = assertThrows(InvocationTargetException.class,
				() -> extract.invoke(service,
						new MockMultipartFile("file", "b.zip", "application/zip", zip(unknown)),
						tempDir.resolve("t2")))
			.getCause();
		assertTrue(unk instanceof IOException && unk.getMessage().contains("未知文件"), String.valueOf(unk));

		Map<String, byte[]> incomplete = new LinkedHashMap<>();
		incomplete.put("database.sql", "SELECT 1;".getBytes(StandardCharsets.UTF_8));
		Throwable inc = assertThrows(InvocationTargetException.class,
				() -> extract.invoke(service,
						new MockMultipartFile("file", "b.zip", "application/zip", zip(incomplete)),
						tempDir.resolve("t3")))
			.getCause();
		assertTrue(inc instanceof IOException, String.valueOf(inc));
	}

	private static byte[] zip(Map<String, byte[]> entries) throws IOException {
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		try (ZipOutputStream zos = new ZipOutputStream(out)) {
			for (Map.Entry<String, byte[]> e : entries.entrySet()) {
				zos.putNextEntry(new ZipEntry(e.getKey()));
				zos.write(e.getValue());
				zos.closeEntry();
			}
		}
		return out.toByteArray();
	}

}
