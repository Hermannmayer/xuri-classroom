package cn.surveyking.server.storage;

import cn.surveyking.server.core.constant.LocalStorageNameStrategyEnum;
import cn.surveyking.server.core.constant.LocalStoragePathStrategyEnum;
import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.NestedConfigurationProperty;

import java.io.File;





@ConfigurationProperties("file-storage")
@Data
public class StorageProperties {




	@NestedConfigurationProperty
	private final LocalStorage local = new LocalStorage();

	public final ThumbImage thumbImage = new ThumbImage();








	private long maxPublicFileSizeMb = 10;


	private int maxPublicUploadsPerMinute = 10;


	private int maxPublicUploadsPerProjectPerMinute = 60;


	private long maxProjectStorageMb = 1024;


	private long maxTotalPublicStorageMb = 5120;


	private long maxImagePixels = 16000000L;








	private int maxImageWidth = 1920;







	private float imageQuality = 0.85f;


	/** 回收站保留天数，到期由回收站清理任务物理删除 */
	private int trashRetentionDays = 30;


	/** 分享链接默认有效天数 */
	private int shareExpireDays = 7;


	/** 非公开上传的单文件上限（MB），公开答题另有 maxPublicFileSizeMb */
	private long maxFileSizeMb = 2048;


	/** 上传并发上限，超过直接 429，避免大图同时解码把堆打满 */
	private int maxConcurrentUploads = 8;


	/** 默认存储平台标识，与 x-file-storage 的 platform 对齐 */
	private String defaultPlatform = "local-1";


	private String provider = "local";


	/** 按 id 批量查询的硬上限，防止一次请求把整张表捞进内存 */
	private int maxListIds = 200;


	/** 文件页单页硬上限，pageSize=-1 不给放行 */
	private int maxPageSize = 200;


	/** 单次存量纳管最多扫描的对象数，防止一次请求把桶扫穿 */
	private int maxIngestObjects = 5000;

	@Data
	public class ThumbImage {




		private int width = 640;




		private int height = 480;

	}

	@Data
	public class LocalStorage {




		private String rootPath;





		private String pathStrategy = LocalStoragePathStrategyEnum.BY_ID.getStrategy();




		private String dateFormat = "yyyyMM" + File.separator + "dd";





		private String nameStrategy = LocalStorageNameStrategyEnum.SEQ_ADN_ORIGINAL_NAME.getStrategy();

	}

}
