package cn.surveyking.server.domain.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.Data;





@Data
public class FileView {




	private String id;




	private String originalName;




	private String previewUrl;

	@JsonIgnore
	private String filePath;

	private Long fileSize;

	private Integer storageType;

	private String mimeType;

	private String origin;

	private String folderId;

	private String storagePlatform;

	private java.util.Date createAt;

	private java.util.Date deletedAt;

	/** 被多少个业务对象引用；0 表示当前无引用（可能是导入或来源已删除） */
	private Long refCount;

	/** 创建人 id，用于「出处」展示 */
	private String createBy;

	private String answerId;

	private String answererName;

	private java.util.Date answerCreateAt;

	private String sessionName;

	private String content;


	@JsonIgnore
	private String questionId;

	/** 上传时命中了相同内容的已有文件（按 sha256），复用而没有重复落盘 */
	private Boolean duplicate;

}
