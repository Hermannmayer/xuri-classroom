package cn.surveyking.server.schema;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

import tools.jackson.databind.ObjectMapper;




class SchemaUpgradeServiceTest {

	private SchemaUpgradeService newService() {
		return new SchemaUpgradeService(null, new ObjectMapper());
	}

	@Test
	void comparesSemanticVersions() {
		assertEquals(0, SchemaUpgradeService.compare("2.1.0", "2.1.0"));
		assertEquals(1, SchemaUpgradeService.compare("2.1.0", "2.0.0"));
		assertEquals(-1, SchemaUpgradeService.compare("2.0.0", "2.1.0"));
		assertEquals(1, SchemaUpgradeService.compare("v2.10.0", "2.9.9"));
		assertEquals(0, SchemaUpgradeService.compare("2.1", "2.1.0"));
	}

	@Test
	void detectsHighestMatchingVersion() {
		SchemaSpec spec = new SchemaSpec();
		spec.setVersions(Arrays.asList(version("2.0.0"), version("2.1.0", "column:t_template.chapter")));

		Set<String> withColumn = new HashSet<>(Arrays.asList("table:t_user", "column:t_template.chapter"));
		assertEquals("2.1.0", newService().detectVersion(spec, withColumn));

		Set<String> withoutColumn = new HashSet<>(Collections.singletonList("table:t_user"));
		assertEquals("2.0.0", newService().detectVersion(spec, withoutColumn));
	}

	/** 只改数据的版本（requires 为空）不能拿来做结构探测：它永远「匹配」，会把排在它前面的 数据迁移（如 V2.3.1 给角色补权限）当成已执行而静默跳过；
	 * 且当任何带 requires 的版本均未命中时，应回落到最低的空-requires 基线版本（如 2.0.0），绝不能回落到最新的发版版本（如 2.12.9）。 */
	@Test
	void dataOnlyVersionsDoNotMaskStructuralVersion() {
		SchemaSpec spec = new SchemaSpec();
		spec.setVersions(Arrays.asList(version("2.0.0"), version("2.1.0", "column:t_template.chapter"),
				version("2.3.0"), version("2.3.1"), version("2.12.9")));
		Set<String> withColumn = new HashSet<>(Arrays.asList("table:t_user", "column:t_template.chapter"));
		assertEquals("2.1.0", newService().detectVersion(spec, withColumn));

		assertEquals("2.0.0", newService().detectVersion(spec, new HashSet<>(Collections.singletonList("table:t_user"))));
	}

	/** 真实 schema.json 回归：纯老版卷王库（只有基础表）不应被探测为 2.12.9，而必须落回 2.0.0 基线 */
	@Test
	void legacyBaselineDatabaseFallsBackToLowestBaselineVersion() {
		SchemaUpgradeService service = newService();
		SchemaSpec realSpec = service.loadSpec();
		Set<String> baselineOnly = new HashSet<>(
				Arrays.asList("table:t_user", "table:t_role", "table:t_project", "table:t_sys_info"));
		assertEquals("2.0.0", service.detectVersion(realSpec, baselineOnly));
	}

	@Test
	void baselineMissingIsRejected() {
		SchemaSpec spec = new SchemaSpec();
		spec.getBaseline().setRequires(Arrays.asList("table:t_user", "table:t_role"));
		SchemaUpgradeException error = assertThrows(SchemaUpgradeException.class,
				() -> newService().assertBaseline(spec, new HashSet<>(Collections.singletonList("table:t_user"))));
		assertEquals(true, error.getMessage().contains("table:t_role"));
	}

	@Test
	void ignoresCaseWhenMatching() {
		SchemaSpec spec = new SchemaSpec();
		spec.setVersions(Arrays.asList(version("2.0.0"), version("2.1.0", "column:t_template.chapter")));
		Set<String> upper = new HashSet<>(Collections.singletonList("COLUMN:T_TEMPLATE.CHAPTER"));
		assertEquals("2.1.0", newService().detectVersion(spec, upper));
	}

	/** 复现 2026-11-17 的事故：加了 V2.2.1 迁移脚本却忘了改 VERSION（程序还是 2.2.0）， 数据库也停在 2.2.0 */
	@Test
	void rejectsMigrationScriptsNewerThanBothAppAndDatabase() {
		SchemaUpgradeService service = newService();
		SchemaUpgradeException error = assertThrows(SchemaUpgradeException.class,
				() -> service.assertNoFutureScripts("2.2.0", "2.2.0"));
		assertEquals(true, error.getMessage().contains("VERSION"));
	}

	/** 回滚场景不能拦：库结构已经是 2.2.1，程序退回 2.2.0 */
	@Test
	void allowsRollbackWhenDatabaseIsAlreadyNewer() {
		SchemaUpgradeService service = newService();
		String latest = latestScriptVersion();
		assertDoesNotThrow(() -> service.assertNoFutureScripts("2.0.0", latest));
	}

	/** 版本对齐（正常发版）时不该报错 */
	@Test
	void allowsWhenAppVersionCoversAllScripts() {
		SchemaUpgradeService service = newService();
		String latest = latestScriptVersion();
		assertDoesNotThrow(() -> service.assertNoFutureScripts(latest, latest));
	}

	/** 取 db/migration 下最高的脚本版本 */
	private static String latestScriptVersion() {
		try {
			Resource[] resources = new PathMatchingResourcePatternResolver()
					.getResources("classpath*:db/migration/V*.sql");
			String latest = "0.0.0";
			for (Resource resource : resources) {
				String name = resource.getFilename();
				if (name == null) {
					continue;
				}
				String version = name.substring(1, name.indexOf("__"));
				if (SchemaUpgradeService.compare(version, latest) > 0) {
					latest = version;
				}
			}
			return latest;
		}
		catch (Exception e) {
			throw new IllegalStateException("读取迁移脚本版本失败", e);
		}
	}

	private SchemaSpec.VersionSpec version(String value, String... requires) {
		SchemaSpec.VersionSpec spec = new SchemaSpec.VersionSpec();
		spec.setVersion(value);
		spec.setRequires(Arrays.asList(requires));
		return spec;
	}

}
