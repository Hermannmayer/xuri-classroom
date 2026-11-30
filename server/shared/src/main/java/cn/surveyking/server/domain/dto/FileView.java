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




	private String content;


	@JsonIgnore
	private String questionId;

}
