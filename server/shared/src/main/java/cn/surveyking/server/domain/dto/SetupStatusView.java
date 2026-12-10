package cn.surveyking.server.domain.dto;

import lombok.Data;

/** 首次部署初始化向导的状态视图 */
@Data
public class SetupStatusView {

	private boolean initialized;

	private String siteName;

	private String description;

	private String version;

	private String publicKey;

}
