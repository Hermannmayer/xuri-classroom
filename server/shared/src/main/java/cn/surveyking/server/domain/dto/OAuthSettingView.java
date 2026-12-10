package cn.surveyking.server.domain.dto;

import lombok.Data;


@Data
public class OAuthSettingView {

	private String publicBaseUrl;

	private WechatClient wechatWeb;

	private WechatClient wechatOfficial;

	private WecomClient wecom;

	private AppClient dingtalk;

	private AppClient qq;

	private AppClient feishu;

	@Data
	public static class WechatClient {

		private Boolean enabled;

		private String appId;

		private Boolean secretConfigured;

	}

	@Data
	public static class WecomClient {

		private Boolean enabled;

		private String corpId;

		private String agentId;

		private Boolean secretConfigured;

	}

	@Data
	public static class AppClient {

		private Boolean enabled;

		private String appId;

		private Boolean secretConfigured;

	}

}
