package cn.surveyking.server.domain.dto;

import lombok.Data;

/** 删除目录的结果：folders 是这次软删的目录数（含子目录），files 是送进回收站的文件数 */
@Data
public class FolderDeleteResult {

	private int files;

	private int folders;

}
