package cn.surveyking.server.domain.dto;

import lombok.Data;

/** 首次部署初始化向导的提交参数 */
@Data
public class SetupInitRequest {

	private String siteName;

	private String description;

	private String adminPassword;

	private Boolean registerEnabled;

	private Boolean captchaEnabled;

}
