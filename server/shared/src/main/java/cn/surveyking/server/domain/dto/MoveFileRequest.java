package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.List;

/** 批量把文件移动到指定目录；folderId 为空表示移到根目录 */
@Data
public class MoveFileRequest {

	private List<String> ids;

	private String folderId;

}
