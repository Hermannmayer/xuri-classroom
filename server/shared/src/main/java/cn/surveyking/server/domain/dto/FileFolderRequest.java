package cn.surveyking.server.domain.dto;

import lombok.Data;

/** 目录新建/改名入参：parentId 为空或 "0" 表示根，改名走 update 时只认 name 与 sortCode */
@Data
public class FileFolderRequest {

	private String id;

	private String parentId;

	private String name;

	private Integer sortCode;

}
