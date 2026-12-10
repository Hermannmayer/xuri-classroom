package cn.surveyking.server.domain.dto;

import lombok.Data;


@Data
public class OAuthSettingRequest {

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

		private String appSecret;

		private Boolean clearSecret;

		@Override
		public String toString() {
			return "WechatClient(enabled=" + enabled + ", appId=" + appId + ", appSecret=<redacted>, clearSecret="
					+ clearSecret + ")";
		}

	}

	@Data
	public static class WecomClient {

		private Boolean enabled;

		private String corpId;

		private String agentId;

		private String secret;

		private Boolean clearSecret;

		@Override
		public String toString() {
			return "WecomClient(enabled=" + enabled + ", corpId=" + corpId + ", agentId=" + agentId
					+ ", secret=<redacted>, clearSecret=" + clearSecret + ")";
		}

	}

	@Data
	public static class AppClient {

		private Boolean enabled;

		private String appId;

		private String appSecret;

		private Boolean clearSecret;

		@Override
		public String toString() {
			return "AppClient(enabled=" + enabled + ", appId=" + appId + ", appSecret=<redacted>, clearSecret="
					+ clearSecret + ")";
		}

	}

}
