package cn.surveyking.server.domain.dto;

import lombok.Data;

/** 存量纳管结果：扫了多少、登记了多少、跳过多少（被排除目录或已存在） */
@Data
public class FileIngestResult {

	private String platform;

	private String prefix;

	private int scanned;

	private int created;

	private int skipped;

	private boolean truncated;

}
