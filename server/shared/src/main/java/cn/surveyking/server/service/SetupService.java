package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.SetupInitRequest;
import cn.surveyking.server.domain.dto.SetupStatusView;

/** 首次部署初始化向导服务接口 */
public interface SetupService {

	/** 获取系统是否已完成初始化及基础站点信息 */
	SetupStatusView getStatus();

	/** 执行首次初始化（仅未初始化系统允许调用） */
	void init(SetupInitRequest request);

	/** 重置管理员账号密码，供本机一次性令牌接口调用。 */
	void resetAdminPassword(String newPassword);

}
