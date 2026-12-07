package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/** 存储占用看板：总量 + 按来源 + 按目录（前若干名）+ 回收站 + 各档位配额 */
@Data
public class StorageStatView {

	private long totalBytes;

	private long fileCount;

	private List<Row> byOrigin = new ArrayList<>();

	private List<Row> byFolder = new ArrayList<>();

	/** 回收站占用：与保留天数一起显示，便于判断磁盘何时能回收 */
	private long trashBytes;

	private long trashCount;

	/** 回收站保留天数，到期由每日任务物理删除 */
	private int trashRetentionDays;

	/** 各档位（个人 / 老师 / 课程）的配额与已用 */
	private List<SceneRow> byScene = new ArrayList<>();

	@Data
	public static class Row {

		private String key;

		private String name;

		private long bytes;

		private long count;

	}

	@Data
	public static class SceneRow {

		private String key;

		private String name;

		private long usedBytes;

		private long count;

		/** 0 表示不限制 */
		private long quotaBytes;

		/** 单文件上限（MB），null 表示沿用全局默认 */
		private Long maxFileSizeMb;

	}

}
