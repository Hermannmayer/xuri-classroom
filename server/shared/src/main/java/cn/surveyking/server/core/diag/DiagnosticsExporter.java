// 导出运行日志与详尽系统诊断报告的 ZIP 打包组件。
package cn.surveyking.server.core.diag;

import cn.surveyking.server.core.extension.spi.SystemCapabilityProvider;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.management.ManagementFactory;
import java.lang.management.MemoryMXBean;
import java.lang.management.MemoryUsage;
import java.lang.management.ThreadMXBean;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileStore;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** 汇总指定天数内的日志文件与脱敏运行环境快照，生成诊断 ZIP 包。 */
@Slf4j
@Component
public class DiagnosticsExporter {

	private static final long MAX_FILE_BYTES = 20L * 1024 * 1024;

	private static final long MAX_TOTAL_BYTES = 50L * 1024 * 1024;

	private static final int MAX_ERROR_TAIL = 20;

	private static final int MAX_SLOW_REQUESTS = 10;

	private static final Pattern EXCEPTION_CLASS_PATTERN = Pattern
		.compile("\\b([a-zA-Z0-9_]+(?:\\.[a-zA-Z0-9_]+)+?(?:Exception|Error))\\b");

	private static final Pattern COST_MS_PATTERN = Pattern.compile("costMs=(\\d+)");

	@Autowired(required = false)
	private Environment environment;

	@Value("${sk.logs.dir:./logs}")
	private String logsDir;

	@Value("${version:unknown}")
	private String appVersion;

	@Value("${file-storage.local.root-path:./files}")
	private String storageRootPath;

	@Value("${spring.datasource.hikari.maximum-pool-size:20}")
	private int dbPoolMax;

	@Value("${xuri.oss.attribution-enabled:true}")
	private boolean ossAttributionEnabled = true;

	@Value("${spring.threads.virtual.enabled:true}")
	private boolean virtualThreadsEnabled;

	@Value("${sk.web.spa.enabled:false}")
	private boolean spaEnabled;

	/** 打包最近 days 天的日志文件及 diagnostics.txt 报告为 ZIP 字节数组。 */
	public byte[] export(int days) {
		int safeDays = Math.max(days, 1);
		LocalDate from = LocalDate.now().minusDays(safeDays - 1L);
		Path root = Paths.get(logsDir).toAbsolutePath().normalize();
		ByteArrayOutputStream buffer = new ByteArrayOutputStream();
		List<String> skipped = new ArrayList<>();
		List<String> manifest = new ArrayList<>();
		int matched = 0;
		try (ZipOutputStream zip = new ZipOutputStream(buffer, StandardCharsets.UTF_8)) {
			if (Files.isDirectory(root)) {
				try (Stream<Path> walk = Files.walk(root, 3)) {
					List<Path> files = walk.filter(Files::isRegularFile).filter(DiagnosticsExporter::isLogFile)
						.sorted()
						.toList();
					for (Path file : files) {
						if (!modifiedSince(file, from)) {
							continue;
						}
						long size = Files.size(file);
						String rel = root.relativize(file).toString().replace('\\', '/');
						if (size > MAX_FILE_BYTES || buffer.size() + size > MAX_TOTAL_BYTES) {
							skipped.add(rel + "（" + (size / 1024 / 1024) + "MB，超出上限）");
							continue;
						}
						zip.putNextEntry(new ZipEntry("logs/" + rel));
						try (BufferedReader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
							String line;
							while ((line = reader.readLine()) != null) {
								zip.write((redactLogLine(line) + "\n").getBytes(StandardCharsets.UTF_8));
							}
						}
						zip.closeEntry();
						manifest.add(String.format(Locale.ROOT, "%s  (%d bytes)", rel, size));
						matched++;
					}
				}
			}
			else {
				skipped.add("日志目录不存在：" + root);
			}
			zip.putNextEntry(new ZipEntry("diagnostics.txt"));
			zip.write(describe(root, safeDays, matched, manifest, skipped).getBytes(StandardCharsets.UTF_8));
			zip.closeEntry();
		}
		catch (IOException ex) {
			log.warn("导出诊断日志失败 logsDir={}", root, ex);
			throw new IllegalStateException("导出诊断日志失败：" + ex.getMessage(), ex);
		}
		return buffer.toByteArray();
	}

	@Autowired(required = false)
	private SystemCapabilityProvider capabilityProvider;

	
	private static final Pattern SECRET_KV_PATTERN = Pattern.compile(
			"(?i)((?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|jwt[_-]?secret|crypto[_-]?key|sk_jwt_secret|sk_crypto_key|db_password)\\s*[:=]\\s*[\"']?)([^\\s\"';,&]+)");

	private static final Pattern BEARER_PATTERN = Pattern.compile("(?i)(Bearer\\s+)[A-Za-z0-9._\\-]+");

	private static final Pattern COOKIE_PATTERN = Pattern.compile("(?i)((?:Set-)?Cookie\\s*:\\s*)([^\\r\\n]+)");

	private static final Pattern SK_KEY_PATTERN = Pattern.compile("\\bsk-[A-Za-z0-9_\\-]{16,}\\b");

	private static String redactLogLine(String line) {
		if (line == null || line.isEmpty()) {
			return "";
		}
		String masked = SECRET_KV_PATTERN.matcher(line).replaceAll("$1***");
		masked = BEARER_PATTERN.matcher(masked).replaceAll("$1***");
		masked = COOKIE_PATTERN.matcher(masked).replaceAll("$1***");
		masked = SK_KEY_PATTERN.matcher(masked).replaceAll("sk-***");
		return masked;
	}

	private String describe(Path root, int days, int matched, List<String> manifest, List<String> skipped) {
		String appName = (capabilityProvider != null && capabilityProvider.brandMeta() != null
				&& capabilityProvider.brandMeta().appName() != null
				&& !capabilityProvider.brandMeta().appName().isBlank())
				? capabilityProvider.brandMeta().appName()
				: "旭日云课堂";
		StringBuilder text = new StringBuilder();
		text.append(appName).append(" 诊断日志包\n");
		text.append("========================================\n");
		text.append("生成时间：")
			.append(LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")))
			.append('\n');
		text.append("应用版本：").append(appVersion).append('\n');
		if (ossAttributionEnabled) {
			text.append("开源仓库：https://github.com/Hermannmayer/xuri-classroom\n");
			text.append("国内镜像：https://gitee.com/MayerHerman/xuri-classroom\n");
			text.append("问题反馈：https://github.com/Hermannmayer/xuri-classroom/issues\n");
		}
		text.append("激活 Profile：").append(resolveProfiles()).append('\n');
		text.append("保留范围：最近 ").append(days).append(" 天\n");
		text.append("日志目录：").append(root).append(Files.isDirectory(root) ? "（存在）" : "（不存在）").append('\n');
		text.append("打包文件数：").append(matched).append('\n');
		text.append("运行目录：").append(Paths.get(".").toAbsolutePath().normalize()).append('\n');

		text.append("\n[运行环境与 JVM]\n");
		text.append("Java：").append(System.getProperty("java.version")).append(" / ")
			.append(System.getProperty("java.vendor")).append('\n');
		text.append("操作系统：").append(System.getProperty("os.name")).append(' ').append(System.getProperty("os.arch"))
			.append(" / CPU 核数：").append(Runtime.getRuntime().availableProcessors()).append('\n');
		text.append("时区与语言：").append(ZoneId.systemDefault()).append(" / ").append(Locale.getDefault()).append('\n');
		text.append("运行时长：").append(formatUptime(ManagementFactory.getRuntimeMXBean().getUptime())).append('\n');
		MemoryMXBean memoryBean = ManagementFactory.getMemoryMXBean();
		MemoryUsage heap = memoryBean.getHeapMemoryUsage();
		MemoryUsage nonHeap = memoryBean.getNonHeapMemoryUsage();
		text.append(String.format(Locale.ROOT, "堆内存：已用 %d MB / 已提交 %d MB / 最大 %d MB%n",
				toMb(heap.getUsed()), toMb(heap.getCommitted()), toMb(heap.getMax())));
		text.append(String.format(Locale.ROOT, "非堆内存：已用 %d MB%n", toMb(nonHeap.getUsed())));
		ThreadMXBean threadBean = ManagementFactory.getThreadMXBean();
		text.append(String.format(Locale.ROOT, "线程数：活跃 %d / 峰值 %d / 守护 %d%n",
				threadBean.getThreadCount(), threadBean.getPeakThreadCount(), threadBean.getDaemonThreadCount()));

		text.append("\n[磁盘空间]\n");
		appendDiskUsage(text, "日志目录", root);
		appendDiskUsage(text, "附件目录", Paths.get(storageRootPath).toAbsolutePath().normalize());

		text.append("\n[关键配置摘要（已脱敏）]\n");
		text.append("HikariCP 最大连接数：").append(dbPoolMax).append('\n');
		text.append("虚拟线程：").append(virtualThreadsEnabled ? "开启" : "关闭").append('\n');
		text.append("内嵌 SPA：").append(spaEnabled ? "开启" : "关闭").append('\n');

		ErrorSummary errorSummary = scanRecentErrors(root);
		text.append("\n[近 24 小时 ERROR 异常 Top 5]\n");
		if (errorSummary.topClasses.isEmpty()) {
			text.append("  （未发现活跃 ERROR 日志）\n");
		}
		else {
			for (Map.Entry<String, Integer> entry : errorSummary.topClasses) {
				text.append("  - ").append(entry.getKey()).append("：").append(entry.getValue()).append(" 次\n");
			}
		}

		text.append("\n[最近 ERROR 摘要（最多 ").append(MAX_ERROR_TAIL).append(" 条）]\n");
		if (errorSummary.tailLines.isEmpty()) {
			text.append("  （无）\n");
		}
		else {
			for (String line : errorSummary.tailLines) {
				text.append("  ").append(line).append('\n');
			}
		}

		List<SlowRequest> slowRequests = scanSlowRequests(root);
		text.append("\n[近 24 小时慢请求 Top ").append(MAX_SLOW_REQUESTS).append("]\n");
		if (slowRequests.isEmpty()) {
			text.append("  （无）\n");
		}
		else {
			for (SlowRequest sr : slowRequests) {
				text.append("  ").append(sr.line).append('\n');
			}
		}

		text.append("\n[打包文件清单]\n");
		if (manifest.isEmpty()) {
			text.append("  （无）\n");
		}
		else {
			for (String item : manifest) {
				text.append("  - ").append(item).append('\n');
			}
		}

		if (!skipped.isEmpty()) {
			text.append("\n[未打包]\n");
			for (String item : skipped) {
				text.append("  - ").append(item).append('\n');
			}
		}

		if (matched == 0) {
			text.append("\n未在本地日志目录找到日志文件。如为容器部署，请同时收集容器标准输出日志发给管理员。\n");
		}
		text.append("\n请把整个 zip 发给管理员；文件里仅含运行日志与脱敏环境信息，不含答卷正文、密码与 Token。\n");
		return text.toString();
	}

	private String resolveProfiles() {
		if (environment == null) {
			return "unknown";
		}
		String[] active = environment.getActiveProfiles();
		return active.length == 0 ? "default" : String.join(", ", active);
	}

	private static void appendDiskUsage(StringBuilder text, String label, Path path) {
		try {
			Path target = Files.exists(path) ? path : path.getParent();
			if (target == null || !Files.exists(target)) {
				text.append(label).append("：路径不存在（").append(path).append("）\n");
				return;
			}
			FileStore store = Files.getFileStore(target);
			text.append(String.format(Locale.ROOT, "%s（%s）：可用 %d MB / 总计 %d MB%n", label, path,
					toMb(store.getUsableSpace()), toMb(store.getTotalSpace())));
		}
		catch (IOException ex) {
			text.append(label).append("：读取失败（").append(ex.getMessage()).append("）\n");
		}
	}

	private static ErrorSummary scanRecentErrors(Path root) {
		Map<String, Integer> counts = new HashMap<>();
		Deque<String> tail = new ArrayDeque<>(MAX_ERROR_TAIL);
		Path errorDir = root.resolve("error");
		if (!Files.isDirectory(errorDir)) {
			return new ErrorSummary(List.of(), List.of());
		}
		LocalDate yesterday = LocalDate.now().minusDays(1);
		try (Stream<Path> files = Files.list(errorDir)) {
			List<Path> active = files.filter(Files::isRegularFile)
				.filter(p -> p.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".log"))
				.filter(p -> modifiedSince(p, yesterday))
				.sorted()
				.toList();
			for (Path file : active) {
				try (BufferedReader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
					String line;
					while ((line = reader.readLine()) != null) {
						Matcher m = EXCEPTION_CLASS_PATTERN.matcher(line);
						if (m.find()) {
							counts.merge(m.group(1), 1, Integer::sum);
						}
						if (line.contains("[ERROR]")) {
							if (tail.size() >= MAX_ERROR_TAIL) {
								tail.removeFirst();
							}
							tail.addLast(truncate(line, 240));
						}
					}
				}
				catch (IOException ignored) {
				}
			}
		}
		catch (IOException ignored) {
		}
		List<Map.Entry<String, Integer>> top = counts.entrySet().stream()
			.sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
			.limit(5)
			.toList();
		return new ErrorSummary(top, new ArrayList<>(tail));
	}

	private static List<SlowRequest> scanSlowRequests(Path root) {
		List<SlowRequest> found = new ArrayList<>();
		Path accessDir = root.resolve("access");
		if (!Files.isDirectory(accessDir)) {
			return found;
		}
		LocalDate yesterday = LocalDate.now().minusDays(1);
		try (Stream<Path> files = Files.list(accessDir)) {
			List<Path> active = files.filter(Files::isRegularFile)
				.filter(p -> p.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".log"))
				.filter(p -> modifiedSince(p, yesterday))
				.toList();
			for (Path file : active) {
				try (BufferedReader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
					String line;
					while ((line = reader.readLine()) != null) {
						if (!line.contains("slow=true")) {
							continue;
						}
						long costMs = 0L;
						Matcher m = COST_MS_PATTERN.matcher(line);
						if (m.find()) {
							costMs = Long.parseLong(m.group(1));
						}
						found.add(new SlowRequest(costMs, truncate(line, 240)));
					}
				}
				catch (IOException ignored) {
				}
			}
		}
		catch (IOException ignored) {
		}
		found.sort(Comparator.comparingLong((SlowRequest s) -> s.costMs).reversed());
		return found.size() > MAX_SLOW_REQUESTS ? found.subList(0, MAX_SLOW_REQUESTS) : found;
	}

	private static String formatUptime(long uptimeMs) {
		Duration d = Duration.ofMillis(Math.max(uptimeMs, 0L));
		long days = d.toDays();
		long hours = d.toHoursPart();
		long mins = d.toMinutesPart();
		long secs = d.toSecondsPart();
		if (days > 0) {
			return String.format(Locale.ROOT, "%d天 %d小时 %d分 %d秒", days, hours, mins, secs);
		}
		return String.format(Locale.ROOT, "%d小时 %d分 %d秒", hours, mins, secs);
	}

	private static long toMb(long bytes) {
		return bytes < 0 ? -1 : bytes / (1024 * 1024);
	}

	private static String truncate(String s, int maxLen) {
		return s.length() <= maxLen ? s : s.substring(0, maxLen) + "...";
	}

	private static boolean isLogFile(Path file) {
		String name = file.getFileName().toString().toLowerCase(Locale.ROOT);
		return name.endsWith(".log") || name.endsWith(".log.zip") || name.endsWith(".gz") || name.endsWith(".txt");
	}

	private static boolean modifiedSince(Path file, LocalDate from) {
		try {
			LocalDate modified = Files.getLastModifiedTime(file).toInstant().atZone(ZoneId.systemDefault())
				.toLocalDate();
			return !modified.isBefore(from);
		}
		catch (IOException ex) {
			return false;
		}
	}

	private record ErrorSummary(List<Map.Entry<String, Integer>> topClasses, List<String> tailLines) {
	}

	private record SlowRequest(long costMs, String line) {
	}

}
