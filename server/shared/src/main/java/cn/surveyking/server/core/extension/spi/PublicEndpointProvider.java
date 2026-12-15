// 定义外部扩展声明的匿名白名单路径 SPI，开源版默认返回空列表。
package cn.surveyking.server.core.extension.spi;

import java.util.Collections;
import java.util.List;

/** 向 Spring Security 注册额外的匿名放行路径。 */
public interface PublicEndpointProvider {

	default List<String> publicEndpoints() {
		return Collections.emptyList();
	}

}
