// 验证 FileServiceImpl 的 SVG 安全下载头降级与 FilePermissionEvaluator 的匿名未绑定附件隔离。
package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.domain.dto.FileQuery;
import cn.surveyking.server.domain.mapper.FileViewMapper;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ClassResourceMapper;
import cn.surveyking.server.mapper.FileAclMapper;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.mapper.FileShareMapper;
import cn.surveyking.server.mapper.ProjectMapper;
import cn.surveyking.server.mapper.ProjectSessionMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.service.AnonymousIdentityService;
import cn.surveyking.server.service.ClassService;
import cn.surveyking.server.service.FileCatalogService;
import cn.surveyking.server.service.FilePolicyService;
import cn.surveyking.server.service.FileRefService;
import cn.surveyking.server.service.ProjectService;
import cn.surveyking.server.service.SurveyService;
import cn.surveyking.server.storage.StorageProperties;
import cn.surveyking.server.storage.StorageService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.Date;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class FilePreviewSecurityTest {

	@AfterEach
	void clearSecurityContext() {
		SecurityContextHolder.clearContext();
	}

	@Test
	@SuppressWarnings("unchecked")
	void svgInlineRequestForcesAttachmentAndOctetStreamWithNosniff() {
		StorageService storageService = mock(StorageService.class);
		when(storageService.defaultPlatform()).thenReturn("local");
		when(storageService.downloadAsStream(anyString(), anyString()))
			.thenReturn(new ByteArrayInputStream("<svg/>".getBytes(StandardCharsets.UTF_8)));

		File svgFile = new File();
		svgFile.setId("f-svg");
		svgFile.setOriginalName("xss.svg");
		svgFile.setFilePath("2026/01/xss.svg");
		svgFile.setStoragePlatform("local");

		FileServiceImpl fileService = new FileServiceImpl(storageService, mock(FileViewMapper.class),
				new StorageProperties(), mock(FileRefService.class), mock(FileShareMapper.class),
				mock(FileFolderMapper.class), mock(FileCatalogService.class), mock(ProjectMapper.class),
				mock(RepoMapper.class), mock(ProjectSessionMapper.class), mock(FilePermissionEvaluator.class),
				mock(AnswerMapper.class), mock(ClassService.class), mock(FilePolicyService.class),
				mock(ObjectProvider.class), mock(ProjectService.class), mock(SurveyService.class)) {
			@Override
			public File getById(java.io.Serializable id) {
				return svgFile;
			}
		};

		FileQuery query = new FileQuery("f-svg");
		query.setDispositionType(AppConsts.DispositionTypeEnum.inline);
		ResponseEntity<Resource> response = fileService.loadFile(query);

		assertEquals(MediaType.APPLICATION_OCTET_STREAM, response.getHeaders().getContentType());
		String disposition = response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION);
		assertNotNull(disposition);
		assertTrue(disposition.startsWith("attachment"));
		assertEquals("nosniff", response.getHeaders().getFirst("X-Content-Type-Options"));
	}

	@Test
	@SuppressWarnings("unchecked")
	void unboundAttachmentIsRejectedForDifferentAnonymousSubject() {
		AnonymousIdentityService anonService = mock(AnonymousIdentityService.class);
		ObjectProvider<AnonymousIdentityService> provider = mock(ObjectProvider.class);
		when(provider.getIfAvailable()).thenReturn(anonService);

		FilePermissionEvaluator evaluator = new FilePermissionEvaluator(mock(AnswerMapper.class),
				mock(FileAclMapper.class), mock(ClassResourceMapper.class), mock(AnswerAccessGuard.class), provider);

		File unboundFile = new File();
		unboundFile.setId("f-anon");
		unboundFile.setStorageType(StorageTypeEnum.ANSWER_ATTACHMENT.getType());
		unboundFile.setProjectId("proj1");
		unboundFile.setAnswerId(null);
		unboundFile.setAnonymousSubjectId("subj-A");
		unboundFile.setCreateAt(new Date());

		SecurityContextHolder.getContext()
			.setAuthentication(new AnonymousAuthenticationToken("test-key", "anonymousUser",
					AuthorityUtils.createAuthorityList("ROLE_ANONYMOUS")));
		when(anonService.currentSubjectId()).thenReturn("subj-B");
		assertFalse(evaluator.canRead(unboundFile));

		when(anonService.currentSubjectId()).thenReturn("subj-A");
		assertTrue(evaluator.canRead(unboundFile));
	}

}
