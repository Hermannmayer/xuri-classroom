package cn.surveyking.server;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * 开源底座后端源码级边界守卫测试（补充 ArchUnit 字节码检查之外的规则）：
 * 1. rdbms/impl 下 Service 实现禁止使用 @Lazy 掩盖循环依赖；
 * 2. 开源代码禁止引用商业版包路径或内嵌 xuri.demo.enabled 开关。
 */
class ArchitectureGuardTest {

	@Test
	void enforceOpenCoreArchitectureBoundaries() throws IOException {
		Path serverRoot = resolveServerRoot();
		List<String> violations = new ArrayList<>();

		try (Stream<Path> stream = Files.walk(serverRoot)) {
			List<Path> javaFiles = stream.filter(p -> p.toString().endsWith(".java"))
					.filter(p -> !p.toString().replace('\\', '/').contains("/src/test/"))
					.toList();

			for (Path file : javaFiles) {
				String rel = serverRoot.relativize(file).toString().replace('\\', '/');
				String content = Files.readString(file, StandardCharsets.UTF_8);

				if (rel.startsWith("rdbms/src/main/java/cn/surveyking/server/impl/")
						&& content.contains("@Lazy")) {
					violations.add("[LAZY-CYCLE] " + rel);
				}

				if (content.contains("cn.surveyking.server.pro.") || content.contains("xuri.demo.enabled")) {
					violations.add("[OSS-BOUNDARY-LEAK] " + rel);
				}
			}
		}

		assertTrue(violations.isEmpty(), "后端架构边界检查失败:\n" + String.join("\n", violations));
	}

	private static Path resolveServerRoot() {
		Path cwd = Path.of("").toAbsolutePath();
		if (Files.isDirectory(cwd.resolve("api")) && Files.isDirectory(cwd.resolve("rdbms"))) {
			return cwd;
		}
		if (cwd.getFileName() != null && "api".equals(cwd.getFileName().toString())
				&& Files.isDirectory(cwd.getParent().resolve("rdbms"))) {
			return cwd.getParent();
		}
		return cwd.resolve("server");
	}

}
