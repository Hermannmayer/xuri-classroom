package cn.surveyking.server.domain.dto;

import lombok.Data;

import java.util.Date;

/** 文件被谁引用：ownerType 目前是 project/repo/answer，课程落地后加 course；exists 表示被引用的主体是否还在 */
@Data
public class FileRefView {

	private String ownerType;

	private String ownerId;

	private String name;

	private String questionId;

	private String questionTitle;

	private boolean exists;

	private Date createAt;

}
