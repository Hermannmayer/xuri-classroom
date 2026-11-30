package cn.surveyking.server.service;

import cn.surveyking.server.domain.dto.CourseMaterialQuery;
import cn.surveyking.server.domain.dto.CourseMaterialView;

import java.util.List;

/** 课程资料契约：课程实体落地前没有实现类，没有注入方时不影响容器启动 */
public interface CourseFileService {

	/** 列出课程资料；课程实体落地前由调用方忽略，后端返回空列表 */
	List<CourseMaterialView> listMaterials(CourseMaterialQuery query);

	/** 生成课程资料的访问地址；课程实体落地前由调用方忽略 */
	String buildMaterialUrl(String fileId);

}
