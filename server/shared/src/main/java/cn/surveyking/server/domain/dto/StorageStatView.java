package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/** 存储占用看板：总量 + 按来源 + 按目录（前若干名） */
@Data
public class StorageStatView {

	private long totalBytes;

	private long fileCount;

	private List<Row> byOrigin = new ArrayList<>();

	private List<Row> byFolder = new ArrayList<>();

	@Data
	public static class Row {

		private String key;

		private String name;

		private long bytes;

		private long count;

	}

}
