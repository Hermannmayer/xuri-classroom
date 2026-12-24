package cn.surveyking.server.core.uitls;

import cn.surveyking.server.core.exception.ErrorCodeException;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** 验证 ExcelImportSecurity 对空文件、缺清单、路径遍历与高压缩比 ZIP 炸弹的拦截。 */
class ExcelImportSecurityTest {

	@Test
	void rejectsNullEmptyAndMissingContentTypes() throws IOException {
		assertThrows(ErrorCodeException.class, () -> ExcelImportSecurity.validateFile(null));
		assertThrows(ErrorCodeException.class,
				() -> ExcelImportSecurity.validateFile(new MockMultipartFile("file", "a.xlsx", null, new byte[0])));
		byte[] noManifest = buildZip(Map.of("xl/workbook.xml", "<workbook/>".getBytes(StandardCharsets.UTF_8)));
		assertThrows(ErrorCodeException.class,
				() -> ExcelImportSecurity.validateFile(new MockMultipartFile("file", "a.xlsx", null, noManifest)));
	}

	@Test
	void rejectsTraversalAndAbsoluteZipEntries() throws IOException {
		String[] unsafe = { "../evil.xml", "xl/../../evil.xml", "/etc/passwd", "\\windows\\system32\\a" };
		for (String name : unsafe) {
			byte[] zip = buildZip(Map.of(
					"[Content_Types].xml", "<Types/>".getBytes(StandardCharsets.UTF_8),
					name, "x".getBytes(StandardCharsets.UTF_8)));
			assertThrows(ErrorCodeException.class,
					() -> ExcelImportSecurity.validateFile(new MockMultipartFile("file", "a.xlsx", null, zip)),
					"应拦截危险条目: " + name);
		}
	}

	@Test
	void rejectsHighCompressionRatioZipBomb() throws IOException {
		byte[] zeros = new byte[512 * 1024];
		byte[] zip = buildZip(Map.of(
				"[Content_Types].xml", "<Types/>".getBytes(StandardCharsets.UTF_8),
				"xl/worksheets/sheet1.xml", zeros));
		assertThrows(ErrorCodeException.class,
				() -> ExcelImportSecurity.validateFile(new MockMultipartFile("file", "bomb.xlsx", null, zip)));
	}

	@Test
	void acceptsMinimalValidXlsxZipStructure() throws IOException {
		byte[] zip = buildZip(Map.of(
				"[Content_Types].xml", "<Types/>".getBytes(StandardCharsets.UTF_8),
				"xl/workbook.xml", "<workbook/>".getBytes(StandardCharsets.UTF_8)));
		assertDoesNotThrow(() -> ExcelImportSecurity.validateFile(
				new MockMultipartFile("file", "ok.xlsx", "application/octet-stream", zip)));
	}

	private static byte[] buildZip(Map<String, byte[]> entries) throws IOException {
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		try (ZipOutputStream zip = new ZipOutputStream(out)) {
			for (Map.Entry<String, byte[]> entry : entries.entrySet()) {
				zip.putNextEntry(new ZipEntry(entry.getKey()));
				zip.write(entry.getValue());
				zip.closeEntry();
			}
		}
		return out.toByteArray();
	}

}
