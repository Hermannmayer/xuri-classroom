package cn.surveyking.server.core.constant;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** 校验权限枚举唯一性、格式、学员专属边界及与前端/数据库种子的同步契约。 */
class PermissionEnumTest {

	@Test
	@DisplayName("权限码不重复")
	void codesAreUnique() {
		Set<String> seen = new HashSet<>();
		for (PermissionEnum value : PermissionEnum.values()) {
			assertTrue(seen.add(value.getCode()), "重复的权限码：" + value.getCode());
		}
	}

	@Test
	@DisplayName("权限码符合 域:对象[:动作] 约定")
	void codeFormat() {
		Pattern pattern = Pattern.compile("^[a-z]+(:[a-zA-Z]+)+$");
		for (PermissionEnum value : PermissionEnum.values()) {
			assertTrue(pattern.matcher(value.getCode()).matches(), "权限码格式不符合约定：" + value.getCode());
		}
	}

	@Test
	@DisplayName("学员专属恰好是这 6 个（新增/删除都要先改 ADR 与前端）")
	void studentOnlySet() {
		Set<String> expected = Set.of("project:answer", "repo:practice", "repo:book", "repo:questions:read",
				"exercise:list", "portal:student");
		Set<String> actual = Arrays.stream(PermissionEnum.values())
			.filter(PermissionEnum::isStudentOnly)
			.map(PermissionEnum::getCode)
			.collect(Collectors.toSet());
		assertEquals(expected, actual, "学员专属集合变了：请同步 ADR-0002、前端 STUDENT_ONLY_PERMISSIONS 与迁移");
	}

	@Test
	@DisplayName("init-mysql.sql 的 admin 角色种子不包含任何学员专属权限")
	void adminSeedDoesNotContainStudentOnly() throws IOException {
		Path initSql = resolveRepoRoot().resolve("server/rdbms/src/main/resources/scripts/init-mysql.sql");
		assertTrue(Files.isRegularFile(initSql), "缺少 init-mysql.sql: " + initSql);
		String sql = Files.readString(initSql, StandardCharsets.UTF_8);
		Matcher m = Pattern.compile("'admin'\\s*,\\s*'staff'\\s*,\\s*'all'\\s*,\\s*'[^']*'\\s*,\\s*'([^']*)'")
			.matcher(sql);
		assertTrue(m.find(), "未找到 admin 角色种子行");
		Set<String> adminCodes = Arrays.stream(m.group(1).split(","))
			.map(String::trim)
			.filter(s -> !s.isEmpty())
			.collect(Collectors.toSet());
		assertFalse(adminCodes.isEmpty(), "admin 种子权限集合不应为空");

		Set<String> studentOnly = Arrays.stream(PermissionEnum.values())
			.filter(PermissionEnum::isStudentOnly)
			.map(PermissionEnum::getCode)
			.collect(Collectors.toSet());
		for (String code : studentOnly) {
			assertFalse(adminCodes.contains(code), "admin 角色种子不应包含学员专属权限: " + code);
		}
	}

	@Test
	@DisplayName("前后端权限码与学员专属集合完全一致")
	void frontendPermissionCodesMatchBackendEnum() throws IOException {
		Path tsFile = resolveRepoRoot().resolve("client/src/auth/permission-codes.ts");
		assertTrue(Files.isRegularFile(tsFile), "缺少 permission-codes.ts: " + tsFile);
		String ts = Files.readString(tsFile, StandardCharsets.UTF_8);

		Set<String> feCodes = new HashSet<>();
		Matcher codeMatcher = Pattern.compile("\\{\\s*code:\\s*\"([^\"]+)\"").matcher(ts);
		while (codeMatcher.find()) {
			feCodes.add(codeMatcher.group(1));
		}
		Set<String> beCodes = Arrays.stream(PermissionEnum.values())
			.map(PermissionEnum::getCode)
			.collect(Collectors.toSet());
		assertEquals(beCodes, feCodes, "PermissionEnum 与 client/src/auth/permission-codes.ts 不一致，请运行 npm run docs:gen");

		Set<String> feStudentOnly = new HashSet<>();
		Matcher soBlock = Pattern.compile("STUDENT_ONLY_PERMISSIONS:\\s*string\\[\\]\\s*=\\s*\\[([\\s\\S]*?)\\];")
			.matcher(ts);
		assertTrue(soBlock.find(), "未找到 STUDENT_ONLY_PERMISSIONS");
		Matcher soItem = Pattern.compile("\"([^\"]+)\"").matcher(soBlock.group(1));
		while (soItem.find()) {
			feStudentOnly.add(soItem.group(1));
		}
		Set<String> beStudentOnly = Arrays.stream(PermissionEnum.values())
			.filter(PermissionEnum::isStudentOnly)
			.map(PermissionEnum::getCode)
			.collect(Collectors.toSet());
		assertEquals(beStudentOnly, feStudentOnly, "前后端学员专属权限集合不一致");
	}

	private static Path resolveRepoRoot() {
		Path cur = Path.of("").toAbsolutePath();
		while (cur != null) {
			if (Files.isRegularFile(cur.resolve("VERSION")) && Files.isDirectory(cur.resolve("client"))
					&& Files.isDirectory(cur.resolve("server"))) {
				return cur;
			}
			cur = cur.getParent();
		}
		throw new IllegalStateException("无法定位仓库根目录，cwd=" + Path.of("").toAbsolutePath());
	}

}
