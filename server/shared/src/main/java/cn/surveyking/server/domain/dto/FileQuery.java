package cn.surveyking.server.domain.dto;

import cn.surveyking.server.core.constant.AppConsts;
import lombok.Data;
import lombok.EqualsAndHashCode;
import org.springframework.http.HttpHeaders;

import java.util.List;

/** 文件查询：既是单文件读取的入参，也是文件页列表的筛选条件；列表走分页，禁止 pageSize=-1 */
@Data
@EqualsAndHashCode(callSuper = true)
public class FileQuery extends PageQuery {

	public FileQuery() {
	}

	public FileQuery(String id) {
		this.id = id;
	}

	Integer type;

	List<String> ids;

	String projectId;

	String questionId;

	String id;

	AppConsts.DispositionTypeEnum dispositionType;

	HttpHeaders headers;

	/** mine（默认，只看本人）/ admin（需 file:manage） */
	String scope;

	/** 所属目录；为空表示根目录（folder_id is null） */
	String folderId;

	/** 文件名前缀，按 like 'kw%' 匹配，不做前置通配 */
	String keyword;

	/** 文件类型分组（逗号分隔）：image/doc/sheet/slide/archive/media/text */
	String kind;

	/** true 时仅返回公开可读（visibility=1）文件 */
	Boolean publicOnly;

	/** true 时查回收站（需 file:restore） */
	Boolean trash;

	String deletedFrom;

	String deletedTo;

}
