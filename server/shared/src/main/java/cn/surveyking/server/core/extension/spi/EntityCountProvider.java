// 定义核心实体总量统计 SPI，供外部扩展做只读容量保护而无需依赖持久化 Mapper。
package cn.surveyking.server.core.extension.spi;

/** 提供核心实体的当前记录总数。 */
public interface EntityCountProvider {

	default long countProjects() {
		return 0L;
	}

	default long countUsers() {
		return 0L;
	}

	default long countRepos() {
		return 0L;
	}

	default long countTemplates() {
		return 0L;
	}

}
