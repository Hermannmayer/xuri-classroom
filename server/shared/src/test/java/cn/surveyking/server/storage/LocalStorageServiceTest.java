package cn.surveyking.server.storage;

import cn.surveyking.server.core.exception.ErrorCodeException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** 验证 LocalStorageService 的读写删列举闭环及路径穿越防护。 */
class LocalStorageServiceTest {

	@Test
	void supportsUploadDownloadRangeListAndDelete(@TempDir Path tempDir) throws Exception {
		LocalStorageService service = createService(tempDir);
		service.uploadFile("local", new ByteArrayInputStream("hello-world".getBytes(StandardCharsets.UTF_8)),
				"dir/a.txt");
		service.uploadFile("local", new ByteArrayInputStream("second".getBytes(StandardCharsets.UTF_8)), "dir/b.txt");

		try (InputStream in = service.downloadAsStream("local", "dir/a.txt")) {
			assertEquals("hello-world", new String(in.readAllBytes(), StandardCharsets.UTF_8));
		}
		try (InputStream range = service.downloadRangeAsStream("local", "dir/a.txt", 6, 5)) {
			assertEquals("world", new String(range.readAllBytes(), StandardCharsets.UTF_8));
		}

		List<StorageObject> listed = service.listObjects("local", "/dir/", null, 10);
		assertEquals(List.of("dir/a.txt", "dir/b.txt"), listed.stream().map(StorageObject::getKey).toList());

		service.deleteFile("local", "dir/a.txt");
		assertThrows(ErrorCodeException.class, () -> service.downloadAsStream("local", "dir/a.txt"));
	}

	@Test
	void rejectsTraversalAndAbsolutePaths(@TempDir Path tempDir) {
		LocalStorageService service = createService(tempDir);
		String[] badPaths = { "../outside.txt", "dir/../../outside.txt", "/etc/passwd", "a\0b.txt" };
		for (String bad : badPaths) {
			assertThrows(RuntimeException.class, () -> service.uploadFile("local",
					new ByteArrayInputStream("x".getBytes(StandardCharsets.UTF_8)), bad), "应拦截路径: " + bad);
			assertThrows(RuntimeException.class, () -> service.downloadAsStream("local", bad), "应拦截读取: " + bad);
		}
	}

	private static LocalStorageService createService(Path root) {
		StorageProperties props = new StorageProperties();
		props.setDefaultPlatform("local");
		props.getLocal().setRootPath(root.toString());
		LocalStorageService service = new LocalStorageService(props);
		service.init();
		return service;
	}

}
