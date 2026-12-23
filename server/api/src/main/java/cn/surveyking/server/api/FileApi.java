package cn.surveyking.server.api;

import cn.surveyking.server.domain.dto.FileQuery;
import cn.surveyking.server.domain.dto.FileShareRequest;
import cn.surveyking.server.domain.dto.FileShareView;
import cn.surveyking.server.domain.dto.FileIngestResult;
import cn.surveyking.server.domain.dto.FileView;
import cn.surveyking.server.domain.dto.MoveFileRequest;
import cn.surveyking.server.domain.dto.StorageStatView;
import cn.surveyking.server.domain.dto.UploadFileRequest;
import cn.surveyking.server.service.FileIngestService;
import cn.surveyking.server.service.FilePolicyService;
import cn.surveyking.server.service.FileService;
import cn.surveyking.server.core.common.PaginationResponse;
import lombok.AllArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;





@RestController
@RequestMapping("${api.prefix}/file")
@AllArgsConstructor
public class FileApi {

	private final FileService fileService;

	private final FileIngestService fileIngestService;

	private final FilePolicyService filePolicyService;

	private final cn.surveyking.server.impl.FileChunkUploadService fileChunkUploadService;






	@GetMapping
	@PreAuthorize("hasAuthority('file:detail')")
	public ResponseEntity<Resource> getFile(FileQuery query) {
		query.setHeaders(null);
		return fileService.loadUserFile(query);
	}






	@GetMapping("/list")
	@PreAuthorize("hasAuthority('file:list')")
	public List<FileView> listFiles(FileQuery query) {
		return fileService.listFiles(query);
	}

	@GetMapping("/page")
	@PreAuthorize("hasAuthority('file:list')")
	public PaginationResponse<FileView> pageFiles(FileQuery query) {
		return fileService.listPage(query);
	}

	/** 文件库选择：挑一个全站可读的已有文件，供资料题与富文本复用；不要求 file:manage */
	@GetMapping("/picker")
	@PreAuthorize("hasAuthority('file:detail')")
	public PaginationResponse<FileView> pickerFiles(FileQuery query) {
		return fileService.pickerPage(query);
	}

	@PostMapping("/move")
	@PreAuthorize("hasAuthority('file:folder')")
	public void moveFiles(@RequestBody MoveFileRequest request) {
		fileService.moveToFolder(request.getIds(), request.getFolderId());
	}

	/** 添加文件（上传附件 / 图片）；返回 文件信息 */
	@PostMapping("/create")
	@PreAuthorize("hasAnyAuthority('file:upload','file:import') or hasRole('admin')")
	public FileView upload(UploadFileRequest request) {
		request.setPublicUpload(false);
		request.setAllowAvatarPublicRead(false);
		request.setBasePath(null);
		return fileService.upload(request);
	}





	@PostMapping("/delete")
	@PreAuthorize("hasAuthority('file:delete')")
	public void deleteImage(@RequestBody UploadFileRequest request) {
		fileService.deleteFile(request.getId());
	}

	@PostMapping("/deleteBatch")
	@PreAuthorize("hasAuthority('file:delete')")
	public int deleteBatch(@RequestBody MoveFileRequest request) {
		return fileService.trashAll(request.getIds());
	}

	@PostMapping("/restore")
	@PreAuthorize("hasAuthority('file:restore')")
	public void restore(@RequestParam("id") String id) {
		fileService.restore(id);
	}

	@PostMapping("/purge")
	@PreAuthorize("hasAuthority('file:restore')")
	public void purge(@RequestParam("id") String id) {
		fileService.purgeFromTrash(id);
	}

	@PostMapping("/restore/batch")
	@PreAuthorize("hasAuthority('file:restore')")
	public Map<String, Integer> restoreBatch(@RequestBody MoveFileRequest request) {
		return fileService.restoreAll(request.getIds());
	}

	@PostMapping("/purge/batch")
	@PreAuthorize("hasAuthority('file:restore')")
	public Map<String, Integer> purgeBatch(@RequestBody MoveFileRequest request) {
		return fileService.purgeAllFromTrash(request.getIds());
	}

	@GetMapping("/share/list")
	@PreAuthorize("hasAuthority('file:share')")
	public List<FileShareView> listShares(@RequestParam("id") String id) {
		return fileService.listShares(id);
	}

	@PostMapping("/share")
	@PreAuthorize("hasAuthority('file:share')")
	public FileShareView createShare(@RequestBody FileShareRequest request) {
		return fileService.createShare(request.getId(), request.getDays(), request.getMaxDownloads());
	}

	@DeleteMapping("/share/{id}")
	@PreAuthorize("hasAuthority('file:share')")
	public void revokeShare(@PathVariable("id") String id) {
		fileService.revokeShare(id);
	}

	@PostMapping("/manageDelete")
	@PreAuthorize("hasAuthority('file:manage')")
	public void manageDelete(@RequestBody UploadFileRequest request) {
		fileService.trashAsManager(request.getId());
	}






	@PostMapping("/ingest")
	@PreAuthorize("hasAuthority('file:manage')")
	public FileIngestResult ingest(@RequestParam(value = "platform", required = false) String platform,
			@RequestParam(value = "prefix", required = false) String prefix) {
		return fileIngestService.ingest(platform, prefix);
	}

	/** 初始化大文件分片断点续传 */
	@PostMapping("/chunk/init")
	@PreAuthorize("hasAnyAuthority('file:upload','file:import') or hasRole('admin')")
	public cn.surveyking.server.impl.FileChunkUploadService.ChunkInitResponse chunkInit(
			@RequestBody cn.surveyking.server.impl.FileChunkUploadService.ChunkInitRequest request) {
		return fileChunkUploadService.init(request);
	}

	/** 上传单个文件分片 */
	@PostMapping("/chunk/part")
	@PreAuthorize("hasAnyAuthority('file:upload','file:import') or hasRole('admin')")
	public void chunkPart(@RequestParam("uploadId") String uploadId,
			@RequestParam("chunkIndex") int chunkIndex,
			@RequestParam("file") org.springframework.web.multipart.MultipartFile file) {
		fileChunkUploadService.uploadPart(uploadId, chunkIndex, file);
	}

	/** 合并分片并统一入库 */
	@PostMapping("/chunk/complete")
	@PreAuthorize("hasAnyAuthority('file:upload','file:import') or hasRole('admin')")
	public FileView chunkComplete(
			@RequestBody cn.surveyking.server.impl.FileChunkUploadService.ChunkCompleteRequest request) {
		return fileChunkUploadService.complete(request);
	}

	/** 主动取消分片上传并清理临时目录 */
	@PostMapping("/chunk/abort")
	@PreAuthorize("hasAnyAuthority('file:upload','file:import') or hasRole('admin')")
	public void chunkAbort(@RequestParam("uploadId") String uploadId) {
		fileChunkUploadService.abort(uploadId);
	}

	/** 批量下载：把选中的文件打成一个 zip */
	@PostMapping("/download/zip")
	@PreAuthorize("hasAuthority('file:detail')")
	public ResponseEntity<Resource> downloadZip(@RequestBody MoveFileRequest request) {
		Resource resource = fileService.zipFiles(request.getIds());
		String fileName = "文件-" + new java.text.SimpleDateFormat("yyyyMMdd-HHmm").format(new java.util.Date()) + ".zip";
		return ResponseEntity.ok()
				.header("X-Content-Type-Options", "nosniff")
				.header(org.springframework.http.HttpHeaders.CONTENT_DISPOSITION,
						"attachment; filename*=UTF-8''" + java.net.URLEncoder.encode(fileName, java.nio.charset.StandardCharsets.UTF_8))
				.contentType(org.springframework.http.MediaType.parseMediaType("application/zip"))
				.body(resource);
	}

	/** 存储占用看板 + 三档配额使用情况 */
	@GetMapping("/storage")
	@PreAuthorize("hasAuthority('file:manage')")
	public StorageStatView storage() {
		return fileService.storageStat();
	}

	/** 我上传过的文件：学员用来回看自己交过的答卷附件，老师用来找回自己的历史文件 */
	@GetMapping("/mine")
	@PreAuthorize("hasAuthority('file:list')")
	public List<FileView> myUploads(FileQuery query) {
		return fileService.myUploads(query);
	}

	/** 读取上传策略：个人 / 老师 / 课程三档的大小、类型与配额 */
	@GetMapping("/policy")
	@PreAuthorize("hasAuthority('file:manage')")
	public cn.surveyking.server.domain.dto.SystemInfo.FilePolicy filePolicy() {
		return filePolicyService.getPolicy();
	}

	/** 保存上传策略；字段留空表示沿用全局默认或不限制 */
	@PostMapping("/policy")
	@PreAuthorize("hasAuthority('file:manage')")
	public void updateFilePolicy(@RequestBody cn.surveyking.server.domain.dto.SystemInfo.FilePolicy policy) {
		filePolicyService.savePolicy(policy);
	}

	/** 返回当前登录用户在指定档位下实际生效的上传大小与类型限制 */
	@GetMapping("/policy/effective")
	@PreAuthorize("isAuthenticated()")
	public Map<String, Object> effectiveFilePolicy(@RequestParam(value = "scene", required = false) String scene) {
		return filePolicyService.effectivePolicyForCurrentUser(scene);
	}

	@GetMapping("/downloadTemplate")
	// 下载导入模板：凡是「能导入」的角色都应该能拿到模板（附件导入 / 题目导入 / 题库导入）
	@PreAuthorize("hasAnyAuthority('file:import','template:import') or hasRole('admin')")
	public ResponseEntity<Resource> downloadTemplate(String name) {
		return fileService.downloadTemplate(name);
	}

}
