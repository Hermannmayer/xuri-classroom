package cn.surveyking.server.impl;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import javax.sql.DataSource;
import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** 整站备份：把数据库表与本地附件目录打包成一个可下载 ZIP */
@Slf4j
@Component
@RequiredArgsConstructor
public class FullSiteBackupService {

	private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss XXX");

	private static final DateTimeFormatter SQL_DATE_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

	private static final char TICK = 96;

	private static final Set<String> EXCLUDED_TOP_DIRECTORIES = Set.of("update", "updates", "export", "logs", "backup", "backups", "temp");

	private static final String LOCAL_STORAGE_PLATFORM = "local-1";

	private final DataSource dataSource;

	@Value("${file-storage.local.root-path:./files}")
	private String fileRootPath;

	@Value("${sk.backup.max-size-bytes:2147483648}")
	private long maxBackupSize;

	@Value("${xuri.oss.attribution-enabled:true}")
	private boolean ossAttributionEnabled = true;

	public Path createBackup() throws IOException {
		Path root = Paths.get(fileRootPath).toAbsolutePath().normalize();
		long pending = pendingFileBytes(root);
		if (pending > maxBackupSize) {
			throw new IOException("本地附件共 " + humanSize(pending) + "，超过整站备份上限 " + humanSize(maxBackupSize));
		}
		Path zipFile = Files.createTempFile("xuri-classroom-backup-", ".zip");
		try (ZipOutputStream zip = new ZipOutputStream(Files.newOutputStream(zipFile))) {
			int tables = writeDatabase(zip);
			int files = writeFiles(zip, root);
			writeManifest(zip, tables, files);
			writeReadme(zip);
		}
		catch (Exception e) {
			Files.deleteIfExists(zipFile);
			if (e instanceof IOException io) {
				throw io;
			}
			throw new IOException("生成整站备份失败：" + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()), e);
		}
		return zipFile;
	}

	private int writeDatabase(ZipOutputStream zip) throws Exception {
		zip.putNextEntry(new ZipEntry("database.sql"));
		BufferedWriter writer = new BufferedWriter(new OutputStreamWriter(zip, StandardCharsets.UTF_8));
		int count = 0;
		try (Connection connection = dataSource.getConnection(); Statement statement = connection.createStatement()) {
			boolean mysqlFamily = isMysqlOrMariaDb(connection);
			boolean prevAutoCommit = connection.getAutoCommit();
			boolean snapshotStarted = false;
			try {
				if (mysqlFamily) {
					try {
						connection.setAutoCommit(false);
						statement.execute("SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ");
						statement.execute("START TRANSACTION WITH CONSISTENT SNAPSHOT");
						snapshotStarted = true;
					}
					catch (Exception snapshotEx) {
						log.debug("开启一致性快照事务失败，降级为普通读取: {}", snapshotEx.getMessage());
						try {
							connection.setAutoCommit(prevAutoCommit);
						}
						catch (Exception ignored) {
						}
					}
				}
				writer.write("SET NAMES utf8mb4;\n");
				writer.write("SET FOREIGN_KEY_CHECKS=0;\n\n");
				List<String> tables = listBaseTables(statement, mysqlFamily);
				for (String table : tables) {
					String quoted = quoteIdentifier(table);
					writer.write("DROP TABLE IF EXISTS " + quoted + ";\n");
					try (ResultSet result = statement.executeQuery("SHOW CREATE TABLE " + quoted)) {
						if (result.next()) {
							writer.write(result.getString(2));
							writer.write(";\n\n");
						}
					}
					List<String> columns = readableColumns(statement, quoted);
					if (!columns.isEmpty()) {
						String colList = columns.stream().map(FullSiteBackupService::quoteIdentifier)
								.collect(java.util.stream.Collectors.joining(","));
						String select = "SELECT " + colList + " FROM " + quoted;
						try (Statement selectStmt = connection.createStatement(ResultSet.TYPE_FORWARD_ONLY,
								ResultSet.CONCUR_READ_ONLY)) {
							if (mysqlFamily) {
								selectStmt.setFetchSize(Integer.MIN_VALUE);
							}
							try (ResultSet result = selectStmt.executeQuery(select)) {
								while (result.next()) {
									writer.write("INSERT INTO " + quoted + " (" + colList + ") VALUES (");
									for (int i = 1; i <= columns.size(); i++) {
										if (i > 1) writer.write(",");
										writer.write(sqlValue(result.getObject(i)));
									}
									writer.write(");\n");
								}
							}
						}
					}
					writer.write("\n");
					count++;
				}
				writer.write("SET FOREIGN_KEY_CHECKS=1;\n");
			}
			finally {
				if (snapshotStarted) {
					try {
						connection.commit();
					}
					catch (Exception ignored) {
					}
					try {
						connection.setAutoCommit(prevAutoCommit);
					}
					catch (Exception ignored) {
					}
				}
			}
		}
		finally {
			writer.flush();
			zip.closeEntry();
		}
		log.info("整站备份：数据库表 {} 张", count);
		return count;
	}

	private static boolean isMysqlOrMariaDb(Connection connection) {
		try {
			String product = connection.getMetaData().getDatabaseProductName();
			if (product == null) {
				return false;
			}
			String lower = product.toLowerCase(java.util.Locale.ROOT);
			return lower.contains("mysql") || lower.contains("mariadb");
		}
		catch (Exception e) {
			return false;
		}
	}

	private static List<String> listBaseTables(Statement statement, boolean mysqlFamily) throws Exception {
		List<String> tables = new ArrayList<>();
		if (mysqlFamily) {
			try (ResultSet result = statement.executeQuery("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'")) {
				while (result.next()) {
					tables.add(result.getString(1));
				}
				return tables;
			}
			catch (Exception ignored) {
				tables.clear();
			}
		}
		try (ResultSet result = statement.executeQuery("SHOW TABLES")) {
			while (result.next()) {
				tables.add(result.getString(1));
			}
		}
		return tables;
	}

	private static List<String> readableColumns(Statement statement, String quoted) throws Exception {
		List<String> columns = new ArrayList<>();
		try (ResultSet result = statement.executeQuery("SHOW COLUMNS FROM " + quoted)) {
			while (result.next()) {
				String extra = result.getString("Extra");
				if (extra != null && extra.toUpperCase().contains("GENERATED")) {
					continue;
				}
				columns.add(result.getString("Field"));
			}
		}
		return columns;
	}

	private int writeFiles(ZipOutputStream zip, Path root) throws IOException {
		zip.putNextEntry(new ZipEntry("files/"));
		zip.closeEntry();
		if (!Files.isDirectory(root)) {
			log.info("整站备份：附件目录不存在，跳过 {}", root);
			return 0;
		}
		int count = 0;
		try (var paths = Files.walk(root)) {
			var iterator = paths.filter(Files::isRegularFile).iterator();
			while (iterator.hasNext()) {
				Path path = iterator.next();
				if (isExcluded(root, path)) {
					continue;
				}
				String name = root.relativize(path).toString().replace('\\', '/');
				zip.putNextEntry(new ZipEntry("files/" + name));
				Files.copy(path, zip);
				zip.closeEntry();
				count++;
			}
		}
		log.info("整站备份：附件 {} 个", count);
		return count;
	}

	private static long pendingFileBytes(Path root) throws IOException {
		if (!Files.isDirectory(root)) {
			return 0;
		}
		long total = 0;
		try (var paths = Files.walk(root)) {
			var iterator = paths.filter(Files::isRegularFile).iterator();
			while (iterator.hasNext()) {
				Path path = iterator.next();
				if (!isExcluded(root, path)) {
					total += Files.size(path);
				}
			}
		}
		return total;
	}

	private static boolean isExcluded(Path root, Path path) {
		Path relative = root.relativize(path);
		return relative.getNameCount() > 1 && EXCLUDED_TOP_DIRECTORIES.contains(relative.getName(0).toString());
	}

	private void writeManifest(ZipOutputStream zip, int tables, int files) throws IOException {
		zip.putNextEntry(new ZipEntry("manifest.json"));
		StringBuilder sb = new StringBuilder();
		sb.append("{\n  \"format\": \"xuri-full-backup\",\n  \"version\": 1,\n")
				.append("  \"generatedAt\": \"").append(OffsetDateTime.now().format(TIME)).append("\",\n")
				.append("  \"tables\": ").append(tables).append(",\n  \"files\": ").append(files).append(",\n")
				.append("  \"storagePlatforms\": [\"").append(LOCAL_STORAGE_PLATFORM).append("\"]");
		if (ossAttributionEnabled) {
			sb.append(",\n  \"source\": \"https://github.com/Hermannmayer/xuri-classroom\",\n")
					.append("  \"mirror\": \"https://gitee.com/MayerHerman/xuri-classroom\"");
		}
		sb.append("\n}\n");
		zip.write(sb.toString().getBytes(StandardCharsets.UTF_8));
		zip.closeEntry();
	}

	private void writeReadme(ZipOutputStream zip) throws IOException {
		zip.putNextEntry(new ZipEntry("README.txt"));
		StringBuilder sb = new StringBuilder();
		if (ossAttributionEnabled) {
			sb.append("旭日云课堂（Xuri Classroom）整站备份包\n")
					.append("========================================\n")
					.append("项目作者：Hermannmayer（AGPL-3.0 开源项目）\n")
					.append("GitHub  ：https://github.com/Hermannmayer/xuri-classroom\n")
					.append("Gitee   ：https://gitee.com/MayerHerman/xuri-classroom\n")
					.append("恢复文档：https://hermannmayer.github.io/xuri-classroom/\n\n");
		} else {
			sb.append("系统整站备份包\n")
					.append("========================================\n\n");
		}
		sb.append("提示：请勿直接修改 database.sql 与 manifest.json，恢复时在管理员后台「系统设置 -> 备份与恢复」上传本 ZIP 即可。\n");
		zip.write(sb.toString().getBytes(StandardCharsets.UTF_8));
		zip.closeEntry();
	}

	private static String quoteIdentifier(String value) {
		String tick = String.valueOf(TICK);
		return tick + value.replace(tick, tick + tick) + tick;
	}

	private final AtomicBoolean restoring = new AtomicBoolean(false);

	public Map<String, Object> restoreBackup(MultipartFile upload) throws IOException {
		if (upload == null || upload.isEmpty()) {
			throw new IOException("请上传整站备份 ZIP");
		}
		if (upload.getSize() > maxBackupSize) {
			throw new IOException("备份文件超过 " + humanSize(maxBackupSize) + " 限制");
		}
		if (!restoring.compareAndSet(false, true)) {
			throw new IOException("已有恢复任务在进行，请稍后再试");
		}
		Path work = null;
		try {
			work = Files.createTempDirectory("xuri-restore-");
			ExtractResult extracted = extract(upload, work);
			JsonNode manifest = JsonMapper.builder().build().readTree(extracted.manifest());
			if (!"xuri-full-backup".equals(manifest.path("format").asText())
					|| manifest.path("version").asInt(0) != 1) {
				throw new IOException("不是受支持的整站备份格式");
			}
			executeSql(extracted.database());
			int files = restoreFiles(work.resolve("files"));
			Map<String, Object> result = new LinkedHashMap<>();
			result.put("tables", manifest.path("tables").asInt(0));
			result.put("files", files);
			result.put("storagePlatforms", storagePlatforms(manifest));
			result.put("restartRequired", true);
			log.info("整站恢复完成：表 {} 张，附件 {} 个", result.get("tables"), files);
			return result;
		}
		finally {
			if (work != null) {
				deleteRecursively(work);
			}
			restoring.set(false);
		}
	}

	private static List<String> storagePlatforms(JsonNode manifest) {
		List<String> platforms = new ArrayList<>();
		JsonNode node = manifest.path("storagePlatforms");
		if (!node.isArray()) {
			return platforms;
		}
		for (JsonNode platform : node) {
			platforms.add(platform.asText());
		}
		return platforms;
	}

	private ExtractResult extract(MultipartFile upload, Path work) throws IOException {
		Path database = work.resolve("database.sql");
		Path files = work.resolve("files");
		String manifest = null;
		long total = 0;
		Files.createDirectories(files);
		try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(upload.getInputStream()))) {
			ZipEntry entry;
			while ((entry = zip.getNextEntry()) != null) {
				String name = entry.getName().replace('\\', '/');
				if (name.isEmpty()) {
					continue;
				}
				if (name.startsWith("/") || name.contains("../") || name.equals("..")) {
					throw new IOException("备份包含非法路径：" + name);
				}
				if (name.equals("manifest.json")) {
					manifest = readLimited(zip, 1024 * 1024);
					total += manifest.getBytes(StandardCharsets.UTF_8).length;
					continue;
				}
				if (name.equals("README.txt")) {
					total += readLimited(zip, 64 * 1024).getBytes(StandardCharsets.UTF_8).length;
					continue;
				}
				if (name.equals("database.sql")) {
					total = copyLimited(zip, database, total, maxBackupSize);
					continue;
				}
				if (name.startsWith("files/")) {
					String relative = name.substring("files/".length());
					if (relative.isEmpty() || name.endsWith("/")) {
						Files.createDirectories(files);
						continue;
					}
					Path target = files.resolve(relative).normalize();
					if (!target.startsWith(files.normalize())) {
						throw new IOException("备份包含非法附件路径：" + name);
					}
					Files.createDirectories(target.getParent());
					total = copyLimited(zip, target, total, maxBackupSize);
					continue;
				}
				throw new IOException("备份包含未知文件：" + name);
			}
		}
		if (manifest == null || !Files.isRegularFile(database)) {
			throw new IOException("备份缺少 manifest.json 或 database.sql");
		}
		return new ExtractResult(manifest, database);
	}

	private static String readLimited(InputStream input, long max) throws IOException {
		java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
		copyLimited(input, out, 0, max);
		return out.toString(StandardCharsets.UTF_8);
	}

	private static long copyLimited(InputStream input, Path target, long used, long limit) throws IOException {
		try (OutputStream out = Files.newOutputStream(target)) {
			return copyLimited(input, out, used, limit);
		}
	}

	private static long copyLimited(InputStream input, OutputStream output, long used, long limit) throws IOException {
		byte[] buffer = new byte[8192];
		long total = used;
		int read;
		while ((read = input.read(buffer)) != -1) {
			total += read;
			if (total > limit) {
				throw new IOException("备份解压后超过 " + humanSize(limit) + " 限制");
			}
			output.write(buffer, 0, read);
		}
		return total;
	}

	private void executeSql(Path database) throws IOException {
		try (Connection connection = dataSource.getConnection(); Statement statement = connection.createStatement()) {
			connection.setAutoCommit(false);
			try (BufferedReader reader = Files.newBufferedReader(database, StandardCharsets.UTF_8)) {
				StringBuilder sql = new StringBuilder();
				boolean single = false;
				boolean doubleQuote = false;
				boolean backtick = false;
				boolean lineComment = false;
				boolean blockComment = false;
				boolean escaped = false;
				int ch;
				while ((ch = reader.read()) != -1) {
					char current = (char) ch;
					if (lineComment) {
						if (current == '\n') {
							lineComment = false;
							sql.append('\n');
						}
						continue;
					}
					if (blockComment) {
						if (current == '*' && reader.markSupported()) {
							reader.mark(1);
							if (reader.read() != '/') {
								reader.reset();
							}
							else {
								blockComment = false;
							}
						}
						continue;
					}
					if (single || doubleQuote || backtick) {
						sql.append(current);
						if (escaped) {
							escaped = false;
						}
						else if (current == '\\' && !backtick) {
							escaped = true;
						}
						else if (single && current == '\'') {
							single = false;
						}
						else if (doubleQuote && current == '"') {
							doubleQuote = false;
						}
						else if (backtick && current == 96) {
							backtick = false;
						}
						continue;
					}
					if (current == '-' && reader.markSupported()) {
						reader.mark(1);
						if (reader.read() == '-') {
							lineComment = true;
							continue;
						}
						reader.reset();
					}
					if (current == '#') {
						lineComment = true;
						continue;
					}
					if (current == '/' && reader.markSupported()) {
						reader.mark(1);
						if (reader.read() == '*') {
							blockComment = true;
							continue;
						}
						reader.reset();
					}
					if (current == '\'') {
						single = true;
						sql.append(current);
						continue;
					}
					if (current == '"') {
						doubleQuote = true;
						sql.append(current);
						continue;
					}
					if (current == 96) {
						backtick = true;
						sql.append(current);
						continue;
					}
					if (current == ';') {
						executeStatement(statement, sql.toString());
						sql.setLength(0);
						continue;
					}
					sql.append(current);
				}
				executeStatement(statement, sql.toString());
				connection.commit();
			}
			catch (Exception e) {
				try {
					connection.rollback();
				}
				catch (Exception ignored) {
				}
				throw e;
			}
			finally {
				try {
					statement.execute("SET FOREIGN_KEY_CHECKS=1");
				}
				catch (Exception ignored) {
				}
				try {
					connection.setAutoCommit(true);
				}
				catch (Exception ignored) {
				}
			}
		}
		catch (IOException e) {
			throw e;
		}
		catch (Exception e) {
			throw new IOException("导入 database.sql 失败：" + (e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()), e);
		}
	}

	private static final java.util.regex.Pattern FORBIDDEN_SQL_CLAUSE = java.util.regex.Pattern
			.compile("\\bINTO\\s+(OUTFILE|DUMPFILE)\\b|\\bLOAD_FILE\\s*\\(|\\bLOAD\\s+DATA\\b");

	private static void executeStatement(Statement statement, String sql) throws Exception {
		String trimmed = sql.trim();
		if (trimmed.isEmpty()) {
			return;
		}
		String upper = trimmed.toUpperCase(java.util.Locale.ROOT);
		String upperNoLiterals = stripSqlStringLiterals(upper);
		if (upper.startsWith("DROP DATABASE") || upper.startsWith("CREATE DATABASE")
				|| upper.startsWith("USE ") || upper.startsWith("GRANT ") || upper.startsWith("REVOKE ")
				|| upper.startsWith("CREATE USER") || upper.startsWith("DROP USER")
				|| upper.startsWith("SET GLOBAL") || upper.startsWith("LOAD DATA")
				|| upper.startsWith("INTO OUTFILE") || upper.startsWith("SHUTDOWN")
				|| FORBIDDEN_SQL_CLAUSE.matcher(upperNoLiterals).find()) {
			throw new IOException("备份包含不允许的 SQL：" + upper.substring(0, Math.min(upper.length(), 40)));
		}
		statement.execute(trimmed);
	}

	private static String stripSqlStringLiterals(String sql) {
		StringBuilder out = new StringBuilder(sql.length());
		boolean inSingle = false;
		boolean escaped = false;
		for (int i = 0; i < sql.length(); i++) {
			char c = sql.charAt(i);
			if (inSingle) {
				if (escaped) {
					escaped = false;
				}
				else if (c == '\\') {
					escaped = true;
				}
				else if (c == '\'') {
					if (i + 1 < sql.length() && sql.charAt(i + 1) == '\'') {
						i++;
					}
					else {
						inSingle = false;
					}
				}
				out.append(' ');
			}
			else if (c == '\'') {
				inSingle = true;
				out.append(' ');
			}
			else {
				out.append(c);
			}
		}
		return out.toString();
	}

	private int restoreFiles(Path incoming) throws IOException {
		Path root = Paths.get(fileRootPath).toAbsolutePath().normalize();
		Path parent = root.getParent();
		Files.createDirectories(parent);
		for (String excluded : EXCLUDED_TOP_DIRECTORIES) {
			Path incomingExcluded = incoming.resolve(excluded);
			if (Files.exists(incomingExcluded)) {
				deleteRecursively(incomingExcluded);
			}
		}
		Path old = null;
		boolean replaced = false;
		boolean oldPopulated = false;
		try {
			if (Files.exists(root)) {
				old = Files.createTempDirectory(parent, ".xuri-old-files-");
				moveOrCopyDirectory(root, old);
				oldPopulated = true;
			}
			moveOrCopyDirectory(incoming, root);
			if (old != null) {
				for (String excluded : EXCLUDED_TOP_DIRECTORIES) {
					Path savedExcluded = old.resolve(excluded);
					if (Files.exists(savedExcluded)) {
						moveOrCopyDirectory(savedExcluded, root.resolve(excluded));
					}
				}
			}
			replaced = true;
		}
		catch (IOException e) {
			if (old != null && oldPopulated && Files.exists(old)) {
				try {
					moveOrCopyDirectory(old, root);
					replaced = true;
				}
				catch (IOException rollbackError) {
					log.error("回滚附件目录失败，旧附件保留于 {}", old, rollbackError);
				}
			}
			throw new IOException("恢复附件目录失败：" + e.getMessage(), e);
		}
		finally {
			if (old != null && (replaced || !oldPopulated)) {
				deleteRecursively(old);
			}
		}
		try (var paths = Files.walk(root)) {
			return (int) paths.filter(Files::isRegularFile).filter(p -> !isExcluded(root, p)).count();
		}
	}

	private static void moveOrCopyDirectory(Path source, Path target) throws IOException {
		try {
			Files.move(source, target, StandardCopyOption.REPLACE_EXISTING);
		}
		catch (IOException e) {
			copyDirectoryRecursively(source, target);
			deleteRecursively(source);
		}
	}

	private static void copyDirectoryRecursively(Path source, Path target) throws IOException {
		try (var paths = Files.walk(source)) {
			for (Path path : (Iterable<Path>) paths::iterator) {
				Path rel = source.relativize(path);
				Path dest = target.resolve(rel);
				if (Files.isDirectory(path)) {
					Files.createDirectories(dest);
				}
				else {
					Files.createDirectories(dest.getParent());
					Files.copy(path, dest, StandardCopyOption.REPLACE_EXISTING);
				}
			}
		}
	}

	private static void deleteRecursively(Path path) {
		if (path == null || !Files.exists(path)) {
			return;
		}
		try (var paths = Files.walk(path)) {
			paths.sorted(java.util.Comparator.reverseOrder()).forEach((item) -> {
				try {
					Files.deleteIfExists(item);
				}
				catch (IOException ignored) {
				}
			});
		}
		catch (IOException ignored) {
		}
	}

	private static String humanSize(long bytes) {
		String[] units = { "B", "KB", "MB", "GB", "TB" };
		double value = bytes;
		int unit = 0;
		while (value >= 1024 && unit < units.length - 1) {
			value /= 1024;
			unit++;
		}
		return unit == 0 ? bytes + "B" : String.format(java.util.Locale.ROOT, "%.1f%s", value, units[unit]);
	}

	private record ExtractResult(String manifest, Path database) {
	}

	private static String sqlValue(Object value) {
		if (value == null) {
			return "NULL";
		}
		if (value instanceof byte[] bytes) {
			StringBuilder hex = new StringBuilder("X'");
			for (byte b : bytes) {
				hex.append(String.format("%02X", b));
			}
			return hex.append("'").toString();
		}
		if (value instanceof Number || value instanceof Boolean) {
			return String.valueOf(value);
		}
		if (value instanceof java.time.LocalDateTime ldt) {
			return "'" + ldt.format(SQL_DATE_TIME) + "'";
		}
		if (value instanceof java.time.OffsetDateTime odt) {
			return "'" + odt.toLocalDateTime().format(SQL_DATE_TIME) + "'";
		}
		if (value instanceof java.time.ZonedDateTime zdt) {
			return "'" + zdt.toLocalDateTime().format(SQL_DATE_TIME) + "'";
		}
		String text = String.valueOf(value)
				.replace("\\", "\\\\")
				.replace("'", "\\'")
				.replace("\r", "\\r")
				.replace("\n", "\\n")
				.replace("\0", "\\0");
		return "'" + text + "'";
	}
}
