package cn.surveyking.server.domain.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;


@Data
@NoArgsConstructor
@AllArgsConstructor
public class OAuthProviderAvailability {

	private boolean wechatWeb;

	private boolean wechatOfficial;

	private boolean wecom;

	private boolean dingtalk;

	private boolean qq;

	private boolean feishu;

}
