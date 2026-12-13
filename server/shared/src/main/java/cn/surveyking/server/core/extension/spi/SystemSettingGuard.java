// 定义系统设置保存前的校验扩展点 SPI。
package cn.surveyking.server.core.extension.spi;

import cn.surveyking.server.domain.dto.SystemInfoRequest;

/** 在持久化系统设置前执行自定义校验或约束。 */
public interface SystemSettingGuard {

	void validateBeforeSave(SystemInfoRequest request);

}
