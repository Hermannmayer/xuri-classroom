package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.Date;

/** 已删目录（回收站的「目录」页）：parentName 是删除前所在位置，fileCount 是子树里仍存活的文件数 */
@Data
public class FileFolderTrashView {

	private String id;

	private String name;

	private String parentName;

	private String path;

	private Date deletedAt;

	private long fileCount;

}
