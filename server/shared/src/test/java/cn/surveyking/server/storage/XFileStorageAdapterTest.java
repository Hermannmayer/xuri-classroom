package cn.surveyking.server.storage;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** XFileStorageAdapter 路径归一化与遍历防护测试。 */
class XFileStorageAdapterTest {

	private final XFileStorageAdapter adapter = new XFileStorageAdapter(new StorageProperties(), null);

	@Test
	void rejectsParentDirectoryTraversalVariants() {
		assertThrows(IllegalArgumentException.class, () -> adapter.normalizeKey("../a"));
		assertThrows(IllegalArgumentException.class, () -> adapter.normalizeKey("a/../../b"));
		assertThrows(IllegalArgumentException.class, () -> adapter.normalizeKey(".. /a"));
		assertThrows(IllegalArgumentException.class, () -> adapter.normalizeKey(".../a"));
		assertThrows(IllegalArgumentException.class, () -> adapter.normalizeKey(".. ./a"));
		assertThrows(IllegalArgumentException.class, () -> adapter.normalizeKey("..\\a"));
		assertThrows(IllegalArgumentException.class, () -> adapter.normalizeKey("a\\..\\..\\b"));
		assertThrows(IllegalArgumentException.class, () -> adapter.normalizeKey("/a/b.txt"));
		assertThrows(IllegalArgumentException.class, () -> adapter.normalizeKey("C:\\a\\b.txt"));
		assertThrows(IllegalArgumentException.class, () -> adapter.normalizeKey("  "));
	}

	@Test
	void normalizesSlashesAndAllowsNormalRelativePaths() {
		assertEquals("a/b.txt", adapter.normalizeKey("a/b.txt"));
		assertEquals("a/b.txt", adapter.normalizeKey("a\\b.txt"));
		assertEquals("a/b.txt", adapter.normalizeKey("./a//b.txt"));
	}

}
