// 定义已发布试卷结构加载与缓存淘汰扩展点 SPI。
package cn.surveyking.server.core.extension.spi;

import cn.surveyking.server.domain.dto.SurveySchema;

/** 加载已发布试卷 Schema 并支持按项目驱逐缓存。 */
public interface ProjectSchemaLoader {

	SurveySchema loadPublished(String projectId);

	void evict(String projectId);

}
