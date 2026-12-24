package cn.surveyking.server.schema;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.Arrays;
import java.util.Comparator;

import static org.junit.jupiter.api.Assertions.assertTrue;

/** 真实 MySQL 建库与全量迁移幂等性集成测试（仅在 -PwithDb 且配置 TEST_DB_URL 时运行）。 */
@Tag("db-integration")
@EnabledIfEnvironmentVariable(named = "TEST_DB_URL", matches = ".+")
class SchemaMigrationMysqlIT {

	@Test
	void initMysqlAndAllMigrationsRunIdempotentlyTwice() throws Exception {
		String url = System.getenv("TEST_DB_URL");
		String user = System.getenv().getOrDefault("TEST_DB_USER", "root");
		String pass = System.getenv().getOrDefault("TEST_DB_PASSWORD", "");
		PathMatchingResourcePatternResolver resolver = new PathMatchingResourcePatternResolver();

		try (Connection conn = DriverManager.getConnection(url, user, pass)) {
			Resource initSql = resolver.getResource("classpath:scripts/init-mysql.sql");
			runSqlFile(conn, initSql.getContentAsString(StandardCharsets.UTF_8));

			Resource[] migrations = resolver.getResources("classpath*:db/migration/V*.sql");
			Arrays.sort(migrations, Comparator.comparing(r -> versionOf(r.getFilename()),
					SchemaMigrationMysqlIT::compareSemver));
			assertTrue(migrations.length > 0, "未找到 db/migration/V*.sql");

			for (int round = 1; round <= 2; round++) {
				for (Resource migration : migrations) {
					runSqlFile(conn, migration.getContentAsString(StandardCharsets.UTF_8));
				}
			}
		}
	}

	private static int compareSemver(String a, String b) {
		int[] pa = parseSemver(a);
		int[] pb = parseSemver(b);
		for (int i = 0; i < 3; i++) {
			if (pa[i] != pb[i]) {
				return Integer.compare(pa[i], pb[i]);
			}
		}
		return 0;
	}

	private static int[] parseSemver(String value) {
		String[] parts = value.split("\\.");
		int[] out = new int[3];
		for (int i = 0; i < 3 && i < parts.length; i++) {
			out[i] = Integer.parseInt(parts[i].trim());
		}
		return out;
	}

	private static String versionOf(String filename) {
		if (filename == null || !filename.startsWith("V")) {
			return "0.0.0";
		}
		int idx = filename.indexOf("__");
		return idx > 1 ? filename.substring(1, idx) : "0.0.0";
	}

	private static void runSqlFile(Connection conn, String content) throws Exception {
		String cleaned = content.replaceAll("(?s)/\\*.*?\\*/", "");
		StringBuilder current = new StringBuilder();
		for (String line : cleaned.split("\\r?\\n")) {
			String trimmed = line.trim();
			if (trimmed.isEmpty() || trimmed.startsWith("--")) {
				continue;
			}
			current.append(line).append('\n');
			if (trimmed.endsWith(";")) {
				String sql = current.toString().trim();
				sql = sql.substring(0, sql.length() - 1).trim();
				current.setLength(0);
				if (!sql.isEmpty()) {
					try (Statement st = conn.createStatement()) {
						st.execute(sql);
					}
				}
			}
		}
	}

}
