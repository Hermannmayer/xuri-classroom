package cn.surveyking.server.domain.dto;

import lombok.Data;

/** 创建分享的入参：days 为空或 <=0 时用默认保留期 */
@Data
public class FileShareRequest {

	private String id;

	private Integer days;

	private Integer maxDownloads;

}
