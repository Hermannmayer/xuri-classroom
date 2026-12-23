package cn.surveyking.server.schema;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.sql.DataSource;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.EncodedResource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.springframework.stereotype.Service;

import tools.jackson.databind.ObjectMapper;

import cn.surveyking.server.core.lock.DistributedLock;
import cn.surveyking.server.schema.SchemaUpgradeResult.Status;
import lombok.extern.slf4j.Slf4j;
























@Slf4j
@Service
public class SchemaUpgradeService {

	private static final Pattern SCRIPT_NAME = Pattern.compile("^V(\\d+\\.\\d+\\.\\d+)__(.+)\\.sql$");

	private static final String CREATE_VERSION_TABLE = "CREATE TABLE IF NOT EXISTS t_schema_version ("
			+ "version varchar(32) NOT NULL COMMENT '库结构版本',"
			+ "applied_at datetime NOT NULL COMMENT '记录时间',"
			+ "source text DEFAULT NULL COMMENT '执行来源（迁移文件名）',"
			+ "PRIMARY KEY (version)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4";

	private final DataSource dataSource;

	private final ObjectMapper objectMapper;

	@Value("${version:unknown}")
	private String appVersion;

	@Value("${sk.schema.auto-upgrade:true}")
	private boolean enabled;

	private volatile SchemaUpgradeResult lastResult;

	private final DistributedLock distributedLock;

	public SchemaUpgradeService(DataSource dataSource, ObjectMapper objectMapper) {
		this(dataSource, objectMapper, null);
	}

	@Autowired
	public SchemaUpgradeService(DataSource dataSource, ObjectMapper objectMapper,
			ObjectProvider<DistributedLock> distributedLockProvider) {
		this.dataSource = dataSource;
		this.objectMapper = objectMapper;
		this.distributedLock = distributedLockProvider == null ? null : distributedLockProvider.getIfAvailable();
	}

	/** 检查并升级结构；返回 本次结果（也缓存给 /api/system） */
	public synchronized SchemaUpgradeResult ensureUpToDate() {
		if (distributedLock != null) {
			return distributedLock.withLock("xuri_schema_upgrade", 60, this::ensureUpToDateInternal);
		}
		return ensureUpToDateInternal();
	}

	private SchemaUpgradeResult ensureUpToDateInternal() {
		if (!enabled) {
			SchemaUpgradeResult result = SchemaUpgradeResult.of(appVersion, null, Status.DISABLED,
					"已通过 sk.schema.auto-upgrade=false 关闭自动升级");
			lastResult = result;
			return result;
		}
		SchemaSpec spec = loadSpec();
		Set<String> snapshot;
		try {
			snapshot = new SchemaProbe(dataSource).snapshot();
		}
		catch (SQLException e) {
			throw new SchemaUpgradeException("读取数据库结构失败：" + e.getMessage(), e);
		}
		assertBaseline(spec, snapshot);
		String dbVersion = detectVersion(spec, snapshot);
		log.info("[schema] 程序版本 {}，数据库结构版本 {}", appVersion, dbVersion);


		assertNoFutureScripts(appVersion, dbVersion);

		if (compare(dbVersion, appVersion) > 0) {
			String message = "数据库结构版本 " + dbVersion + " 高于程序版本 " + appVersion
					+ "（通常是回滚过程序）。不会降级结构，继续启动；如遇功能异常请一并回滚数据库备份。";
			log.warn("[schema] {}", message);
			SchemaUpgradeResult result = SchemaUpgradeResult.of(appVersion, dbVersion, Status.AHEAD, message);
			lastResult = result;
			return result;
		}

		List<MigrationScript> pending = pendingScripts(dbVersion, appVersion);
		if (pending.isEmpty()) {
			assertStructureComplete(spec, appVersion);
			if (dataSource != null && readRecordedVersion() == null && isSemanticVersion(appVersion)) {
				recordVersion(appVersion, "baseline-verified");
			}
			SchemaUpgradeResult result = SchemaUpgradeResult.of(appVersion, dbVersion, Status.OK,
					"数据库结构已是最新，无需迁移");
			lastResult = result;
			return result;
		}

		StringBuilder names = new StringBuilder();
		for (MigrationScript script : pending) {
			if (names.length() > 0) {
				names.append(", ");
			}
			names.append(script.name);
		}
		log.info("[schema] 需要执行 {} 个迁移脚本：{}", pending.size(), names);

		SchemaUpgradeResult result = SchemaUpgradeResult.of(appVersion, appVersion, Status.UPGRADED,
				"已执行 " + pending.size() + " 个迁移脚本");
		for (MigrationScript script : pending) {
			execute(script);
			result.getAppliedScripts().add(script.name);
			recordVersion(script.version, script.name);
		}


		assertStructureComplete(spec, appVersion);
		lastResult = result;
		log.info("[schema] 结构升级完成：{} → {}", dbVersion, appVersion);
		return result;
	}

	public SchemaUpgradeResult getLastResult() {
		return lastResult;
	}

	// ------ 内部实现

	SchemaSpec loadSpec() {
		ClassPathResource resource = new ClassPathResource("db/schema.json");
		if (!resource.exists()) {
			throw new SchemaUpgradeException("找不到结构契约 db/schema.json，jar 不完整。");
		}
		try (InputStream input = resource.getInputStream()) {
			return objectMapper.readValue(input, SchemaSpec.class);
		}
		catch (IOException e) {
			throw new SchemaUpgradeException("解析 db/schema.json 失败：" + e.getMessage(), e);
		}
	}

	void assertBaseline(SchemaSpec spec, Set<String> snapshot) {
		snapshot = normalizeAll(snapshot);
		List<String> missing = new ArrayList<>();
		if (spec.getBaseline() != null && spec.getBaseline().getRequires() != null) {
			for (String require : spec.getBaseline().getRequires()) {
				if (!snapshot.contains(require.toLowerCase(Locale.ROOT))) {
					missing.add(require);
				}
			}
		}
		if (!missing.isEmpty()) {
			throw new SchemaUpgradeException("数据库还没有初始化（缺少 " + String.join(", ", missing)
					+ "）。请先用 init-mysql.sql 建库，或使用安装器/发布包完成首次安装；"
					+ "如果是连错了库，请检查 SPRING_DATASOURCE_URL / DB_NAME。");
		}
	}

	/** 升级/放行之前逐个对象校验：把 schema.json 里所有「不超过程序版本」的版本声明的对象对照一遍， 缺任何一个就抛异常并点名缺的是什么 */
	void assertStructureComplete(SchemaSpec spec, String appVersion) {
		Set<String> snapshot;
		try {
			snapshot = normalizeAll(new SchemaProbe(dataSource).snapshot());
		}
		catch (SQLException e) {
			throw new SchemaUpgradeException("读取数据库结构失败：" + e.getMessage(), e);
		}
		List<String> missing = new ArrayList<>();
		for (SchemaSpec.VersionSpec version : spec.getVersions()) {
			if (version.getRequires() == null || compare(version.getVersion(), appVersion) > 0) {
				continue;
			}
			for (String require : version.getRequires()) {
				if (!snapshot.contains(require.toLowerCase(Locale.ROOT)) && !missing.contains(require)) {
					missing.add(require);
				}
			}
		}
		if (!missing.isEmpty()) {
			throw new SchemaUpgradeException("数据库结构与程序版本不匹配（程序 " + appVersion + "），缺少："
					+ String.join("、", missing) + "。重启服务会自动补；如果重启仍然报这条，说明迁移脚本没跑成功，"
					+ "常见原因是数据库账号没有 ALTER 权限或库被手工改过。请先备份数据库，"
					+ "再把这条信息（含缺失对象名单）发给维护人员。");
		}
	}

	/** 读 t_schema_version 里最高的版本；表不存在（老库）或没有记录时返回 null，交回结构探测 */
	String readRecordedVersion() {
		List<String> versions = new ArrayList<>();
		try (Connection connection = dataSource.getConnection();
				Statement statement = connection.createStatement();
				ResultSet rs = statement.executeQuery("SELECT version FROM t_schema_version")) {
			while (rs.next()) {
				String value = rs.getString(1);
				if (value != null && !value.isBlank()) {
					versions.add(value.trim());
				}
			}
		}
		catch (SQLException e) {
			return null;
		}
		String highest = null;
		for (String version : versions) {
			if (highest == null || compare(version, highest) > 0) {
				highest = version;
			}
		}
		return highest;
	}

	String detectVersion(SchemaSpec spec, Set<String> snapshot) {
		snapshot = normalizeAll(snapshot);
		String recorded = dataSource == null ? null : readRecordedVersion();
		String structural = detectStructuralVersion(spec, snapshot);
		if (recorded != null) {
			String ceiling = isSemanticVersion(appVersion) && compare(appVersion, recorded) < 0 ? appVersion : recorded;
			if (!hasMissingRequiresUpTo(spec, snapshot, ceiling)) {
				return recorded;
			}
			return compare(structural, recorded) < 0 ? structural : recorded;
		}
		return structural;
	}

	private String detectStructuralVersion(SchemaSpec spec, Set<String> snapshot) {
		List<SchemaSpec.VersionSpec> versions = new ArrayList<>(spec.getVersions());
		versions.sort(Comparator.comparing(SchemaSpec.VersionSpec::getVersion, SchemaUpgradeService::compare));
		String matchedVersion = null;
		for (SchemaSpec.VersionSpec candidate : versions) {
			List<String> requires = candidate.getRequires();
			if (requires == null || requires.isEmpty()) {
				if (matchedVersion == null) {
					matchedVersion = candidate.getVersion();
				}
				continue;
			}
			if (!allPresent(requires, snapshot)) {
				break;
			}
			matchedVersion = candidate.getVersion();
		}
		if (matchedVersion != null) {
			return matchedVersion;
		}
		throw new SchemaUpgradeException("无法识别数据库结构版本：db/schema.json 里没有任何版本能匹配当前库。"
				+ "可能是库被手工改过，或程序与数据库不是同一套发布。请先备份数据库，再联系维护人员。");
	}

	private boolean hasMissingRequiresUpTo(SchemaSpec spec, Set<String> snapshot, String ceilingVersion) {
		for (SchemaSpec.VersionSpec candidate : spec.getVersions()) {
			if (candidate.getRequires() == null || candidate.getRequires().isEmpty()
					|| compare(candidate.getVersion(), ceilingVersion) > 0) {
				continue;
			}
			if (!allPresent(candidate.getRequires(), snapshot)) {
				return true;
			}
		}
		return false;
	}

	private static boolean allPresent(List<String> requires, Set<String> snapshot) {
		for (String require : requires) {
			if (!snapshot.contains(require.toLowerCase(Locale.ROOT))) {
				return false;
			}
		}
		return true;
	}

	private static boolean isSemanticVersion(String version) {
		return version != null && version.trim().matches("^[vV]?\\d+\\.\\d+\\.\\d+$");
	}

	/** 加载 classpath 下所有命名合规的迁移脚本（不按版本过滤） */
	List<MigrationScript> loadAllScripts() {
		List<MigrationScript> scripts = new ArrayList<>();
		Resource[] resources;
		try {
			resources = new PathMatchingResourcePatternResolver().getResources("classpath*:db/migration/*.sql");
		}
		catch (IOException e) {
			throw new SchemaUpgradeException("扫描 db/migration 失败：" + e.getMessage(), e);
		}
		for (Resource resource : resources) {
			String name = resource.getFilename();
			if (name == null) {
				continue;
			}
			Matcher matcher = SCRIPT_NAME.matcher(name);
			if (!matcher.matches()) {
				log.warn("[schema] 忽略命名不合规的迁移脚本：{}（应为 V主.次.修订__描述.sql）", name);
				continue;
			}
			scripts.add(new MigrationScript(matcher.group(1), name, resource));
		}
		scripts.sort(Comparator.comparing((MigrationScript s) -> s.version, SchemaUpgradeService::compare)
				.thenComparing(s -> s.name));
		return scripts;
	}

	/** 读取 t_schema_version 中已记录执行过的脚本文件名集合（支持同版本号多脚本场景，如 V2.1.0__*.sql） */
	Set<String> readRecordedScripts() {
		Set<String> recorded = new java.util.HashSet<>();
		if (dataSource == null) {
			return recorded;
		}
		try (Connection connection = dataSource.getConnection();
				Statement statement = connection.createStatement();
				ResultSet rs = statement.executeQuery("SELECT source FROM t_schema_version")) {
			while (rs.next()) {
				String value = rs.getString(1);
				if (value == null || value.isBlank()) {
					continue;
				}
				for (String part : value.split(",")) {
					String trimmed = part.trim();
					if (!trimmed.isEmpty()) {
						recorded.add(trimmed);
					}
				}
			}
		}
		catch (SQLException e) {
			return recorded;
		}
		return recorded;
	}

	List<MigrationScript> pendingScripts(String dbVersion, String appVersion) {
		return pendingScripts(dbVersion, appVersion, readRecordedScripts());
	}

	List<MigrationScript> pendingScripts(String dbVersion, String appVersion, Set<String> recordedScripts) {
		List<MigrationScript> scripts = new ArrayList<>();
		for (MigrationScript script : loadAllScripts()) {
			if (compare(script.version, appVersion) > 0) {
				continue;
			}
			int cmp = compare(script.version, dbVersion);
			if (cmp > 0) {
				scripts.add(script);
			}
			else if (cmp == 0 && recordedScripts != null && !recordedScripts.isEmpty()
					&& !recordedScripts.contains(script.name)) {
				scripts.add(script);
			}
		}
		return scripts;
	}

	/** 拒绝启动：存在「比程序新、且数据库也还没到」的迁移脚本 */
	void assertNoFutureScripts(String appVersion, String dbVersion) {
		List<String> newer = new ArrayList<>();
		for (MigrationScript script : loadAllScripts()) {
			boolean newerThanApp = compare(script.version, appVersion) > 0;
			boolean newerThanDb = compare(script.version, dbVersion) > 0;
			if (newerThanApp && newerThanDb) {
				newer.add(script.name);
			}
		}
		if (!newer.isEmpty()) {
			throw new SchemaUpgradeException("发现版本高于当前程序的迁移脚本：" + String.join("、", newer)
					+ "。当前程序版本（仓库根 VERSION 文件）是 " + appVersion + "，数据库结构版本是 " + dbVersion
					+ "。继续启动会让这些脚本被静默跳过，运行时报列/表不存在。"
					+ "处理办法：把 VERSION 升到这些脚本的最高版本，重新构建并发布。");
		}
	}

	void execute(MigrationScript script) {
		log.info("[schema] 执行迁移 {}", script.name);
		try (Connection connection = dataSource.getConnection()) {
			ScriptUtils.executeSqlScript(connection, new EncodedResource(script.resource, StandardCharsets.UTF_8));
		}
		catch (SQLException | RuntimeException e) {
			throw new SchemaUpgradeException("迁移脚本 " + script.name + " 执行失败：" + e.getMessage()
					+ "；处理建议：先备份数据库，修好脚本或手工补齐结构后重启即可（脚本是幂等的，可重复执行）。", e);
		}
	}

	void recordVersion(String version, String source) {
		try (Connection connection = dataSource.getConnection()) {
			try (Statement statement = connection.createStatement()) {
				statement.execute(CREATE_VERSION_TABLE);
			}
			String mergedSource = source;
			try (PreparedStatement query = connection
					.prepareStatement("SELECT source FROM t_schema_version WHERE version = ?")) {
				query.setString(1, version);
				try (ResultSet rs = query.executeQuery()) {
					if (rs.next()) {
						String existing = rs.getString(1);
						if (existing != null && !existing.isBlank() && source != null && !source.isBlank()) {
							java.util.LinkedHashSet<String> names = new java.util.LinkedHashSet<>();
							for (String part : existing.split(",")) {
								String trimmed = part.trim();
								if (!trimmed.isEmpty()) {
									names.add(trimmed);
								}
							}
							names.add(source.trim());
							mergedSource = String.join(",", names);
						}
					}
				}
			}
			if (mergedSource != null && mergedSource.length() > 256) {
				try (Statement alterStmt = connection.createStatement()) {
					alterStmt.execute(
							"ALTER TABLE t_schema_version MODIFY COLUMN source text DEFAULT NULL COMMENT '执行来源（迁移文件名）'");
				}
				catch (SQLException widenEx) {
					log.warn("[schema] 扩展 t_schema_version.source 列宽失败：{}", widenEx.getMessage());
				}
			}
			try (PreparedStatement ps = connection.prepareStatement(
					"INSERT INTO t_schema_version (version, applied_at, source) VALUES (?, NOW(), ?) "
							+ "ON DUPLICATE KEY UPDATE applied_at = VALUES(applied_at), source = VALUES(source)")) {
				ps.setString(1, version);
				ps.setString(2, mergedSource);
				ps.executeUpdate();
			}
		}
		catch (SQLException e) {
			throw new SchemaUpgradeException("写入 t_schema_version 失败（版本 " + version + "）：" + e.getMessage(), e);
		}
	}

	/** 语义化版本比较：只比较 主.次.修订 的数字段，缺省按 0 */
	public static int compare(String left, String right) {
		int[] a = parse(left);
		int[] b = parse(right);
		for (int i = 0; i < 3; i++) {
			if (a[i] != b[i]) {
				return Integer.compare(a[i], b[i]);
			}
		}
		return 0;
	}

	/** 探针产出的键已经是小写；这里再兜一层，避免调用方传入大小写混杂的集合 */
	private static Set<String> normalizeAll(Set<String> snapshot) {
		Set<String> normalized = new java.util.HashSet<>();
		for (String key : snapshot) {
			if (key != null) {
				normalized.add(key.toLowerCase(Locale.ROOT));
			}
		}
		return normalized;
	}

	private static int[] parse(String version) {
		int[] parts = new int[3];
		if (version == null) {
			return parts;
		}
		String cleaned = version.trim().replaceFirst("^[vV]", "");
		String[] split = cleaned.split("\\.");
		for (int i = 0; i < 3 && i < split.length; i++) {
			try {
				parts[i] = Integer.parseInt(split[i]);
			}
			catch (NumberFormatException e) {
				parts[i] = 0;
			}
		}
		return parts;
	}

	static final class MigrationScript {

		final String version;

		final String name;

		final Resource resource;

		MigrationScript(String version, String name, Resource resource) {
			this.version = version;
			this.name = name;
			this.resource = resource;
		}

	}

}
