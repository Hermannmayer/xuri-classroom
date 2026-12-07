package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.Date;

/** 文件柜目录的对外视图：path 存 id 链（/id1/id2），前端按 parentId 组树，depth 是层级 */
@Data
public class FileFolderView {

	private String id;

	private String parentId;

	private String name;

	private String path;

	private Integer depth;

	private Integer sortCode;

	private String ownerType;

	private String ownerId;

	/** 业务归档类型：repo/project/answer/class/course；个人与系统目录为空 */
	private String bizType;

	/** 业务对象 id */
	private String bizId;

	/** 业务对象归档时间；非空表示目录只读，前端置灰 */
	private Date archivedAt;

	/** 目录子树里第一张图片的 id，网格里当封面用；没有图片时为 null */
	private String coverFileId;

}
