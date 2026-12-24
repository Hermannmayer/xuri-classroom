package cn.surveyking.server.impl;

import cn.surveyking.server.core.constant.AppConsts;
import cn.surveyking.server.core.constant.PermissionEnum;
import cn.surveyking.server.core.constant.StorageTypeEnum;
import cn.surveyking.server.domain.dto.UserInfo;
import cn.surveyking.server.domain.model.File;
import cn.surveyking.server.domain.model.FileFolder;
import cn.surveyking.server.domain.model.Role;
import cn.surveyking.server.mapper.AnswerMapper;
import cn.surveyking.server.mapper.ClassResourceMapper;
import cn.surveyking.server.mapper.DeptRoleMapper;
import cn.surveyking.server.mapper.FileAclMapper;
import cn.surveyking.server.mapper.FileFolderMapper;
import cn.surveyking.server.mapper.FileMapper;
import cn.surveyking.server.mapper.RepoMapper;
import cn.surveyking.server.mapper.RepoPartnerMapper;
import cn.surveyking.server.mapper.UserDeptMapper;
import cn.surveyking.server.service.AnonymousIdentityService;
import cn.surveyking.server.service.FileCatalogService;
import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfo;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.baomidou.mybatisplus.core.toolkit.LambdaUtils;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.User;

import java.util.Collections;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** 覆盖文件可见性 ACL、受管目录隔离与用户提权防线（UserPermissionGuard）。 */
class SecurityBoundaryGuardsTest {

	@BeforeAll
	static void initTableInfo() {
		for (Class<?> type : List.of(FileFolder.class, cn.surveyking.server.domain.model.FileAcl.class,
				cn.surveyking.server.domain.model.ClassResource.class,
				cn.surveyking.server.domain.model.UserDept.class,
				cn.surveyking.server.domain.model.Repo.class,
				cn.surveyking.server.domain.model.RepoPartner.class)) {
			TableInfo tableInfo = TableInfoHelper
				.initTableInfo(new MapperBuilderAssistant(new MybatisConfiguration(), ""), type);
			LambdaUtils.installCache(tableInfo);
		}
	}

	@AfterEach
	void clear() {
		SecurityContextHolder.clearContext();
	}

	@Test
	void filePermissionEvaluatorEnforcesOwnerManageAclAndClassIsolation() {
		FileAclMapper aclMapper = mock(FileAclMapper.class);
		ClassResourceMapper classResourceMapper = mock(ClassResourceMapper.class);
		@SuppressWarnings("unchecked")
		ObjectProvider<AnonymousIdentityService> anonProvider = mock(ObjectProvider.class);
		FilePermissionEvaluator evaluator = new FilePermissionEvaluator(mock(AnswerMapper.class), aclMapper,
				classResourceMapper, mock(AnswerAccessGuard.class), anonProvider);

		File privateFile = new File();
		privateFile.setId("f1");
		privateFile.setCreateBy("owner");
		privateFile.setVisibility(0);
		privateFile.setShared(0);
		privateFile.setStorageType(StorageTypeEnum.FILE_CABINET.getType());

		assertTrue(evaluator.canReadAsUser(privateFile, "owner"));
		authAs("other", "file:list");
		when(classResourceMapper.selectCount(any())).thenReturn(0L);
		assertFalse(evaluator.canReadAsUser(privateFile, "other"));

		authAs("mgr", FilePermissionEvaluator.FILE_MANAGE);
		assertTrue(evaluator.canReadAsUser(privateFile, "mgr"));

		File aclFile = new File();
		aclFile.setId("f2");
		aclFile.setCreateBy("owner");
		aclFile.setVisibility(2);
		authAs("u2", "file:list");
		when(aclMapper.selectCount(any())).thenReturn(0L);
		assertFalse(evaluator.canReadAsUser(aclFile, "u2"));
		when(aclMapper.selectCount(any())).thenReturn(1L);
		assertTrue(evaluator.canReadAsUser(aclFile, "u2"));
	}

	@Test
	void fileFolderServiceIsolatesUserAndSystemFolders() {
		FileFolderMapper folderMapper = mock(FileFolderMapper.class);
		UserDeptMapper userDeptMapper = mock(UserDeptMapper.class);
		RepoMapper repoMapper = mock(RepoMapper.class);
		RepoPartnerMapper repoPartnerMapper = mock(RepoPartnerMapper.class);
		@SuppressWarnings("unchecked")
		ObjectProvider<AnswerAccessGuard> guardProvider = mock(ObjectProvider.class);
		FileFolderServiceImpl service = new FileFolderServiceImpl(folderMapper, mock(FileMapper.class),
				mock(FileCatalogService.class), mock(cn.surveyking.server.service.FileService.class),
				mock(org.springframework.cache.CacheManager.class),
				mock(cn.surveyking.server.mapper.ProjectMapper.class), repoMapper,
				mock(cn.surveyking.server.mapper.ProjectSessionMapper.class), guardProvider, userDeptMapper,
				repoPartnerMapper);

		FileFolder mine = new FileFolder();
		mine.setId("d1");
		mine.setOwnerType("user");
		mine.setOwnerId("u1");

		FileFolder others = new FileFolder();
		others.setId("d2");
		others.setOwnerType("user");
		others.setOwnerId("u2");

		FileFolder unknownSys = new FileFolder();
		unknownSys.setId("d3");
		unknownSys.setOwnerType("system");
		unknownSys.setName("内部系统受管目录");

		when(folderMapper.selectById("d1")).thenReturn(mine);
		when(folderMapper.selectById("d2")).thenReturn(others);
		when(folderMapper.selectById("d3")).thenReturn(unknownSys);

		authAs("u1", "file:list");
		assertTrue(service.canReadFolder("d1"));
		assertFalse(service.canReadFolder("d2"));
		assertFalse(service.canReadFolder("d3"));

		authAs("admin", FilePermissionEvaluator.FILE_MANAGE);
		assertTrue(service.canReadFolder("d2"));
		assertTrue(service.canReadFolder("d3"));
	}

	@Test
	void userPermissionGuardPreventsPrivilegeEscalationAndResolvesDataScope() {
		RoleServiceImpl roleService = mock(RoleServiceImpl.class);
		UserAuthService authService = mock(UserAuthService.class);
		UserPermissionGuard guard = new UserPermissionGuard(roleService, mock(DeptRoleMapper.class), authService,
				mock(UserDeptMembershipService.class));

		UserInfo highPrivilege = new UserInfo();
		highPrivilege.setAuthorities(Set.of(new SimpleGrantedAuthority("system:role:delete")));
		when(authService.buildUserInfo("target-admin")).thenReturn(highPrivilege);

		authAs("teacher", "project:list", PermissionEnum.SYSTEM_USER_CREATE_STUDENT.getCode());
		assertThrows(AccessDeniedException.class, () -> guard.assertManageableUser("target-admin"));

		Role adminRole = new Role();
		adminRole.setId("r-admin");
		adminRole.setCode("admin");
		adminRole.setStatus(AppConsts.USER_STATUS.VALID);
		adminRole.setDataScope("all");
		when(roleService.listByIds(List.of("r-admin"))).thenReturn(List.of(adminRole));
		when(authService.toAuthorityNames(adminRole)).thenReturn(Set.of(AppConsts.ROLE_ADMIN));
		assertThrows(AccessDeniedException.class, () -> guard.assertGrantableRoles(List.of("r-admin")));

		Role studentRole = new Role();
		studentRole.setRoleCategory("student");
		studentRole.setDataScope("self");
		when(authService.listEffectiveRoles("s1")).thenReturn(List.of(studentRole));
		assertEquals("self", guard.resolveDataScope("s1"));

		Role teacherRole = new Role();
		teacherRole.setRoleCategory("staff");
		teacherRole.setDataScope("assigned");
		when(authService.listEffectiveRoles("t1")).thenReturn(List.of(studentRole, teacherRole));
		assertEquals("assigned", guard.resolveDataScope("t1"));
		when(authService.listEffectiveRoles("empty")).thenReturn(Collections.emptyList());
		assertEquals("self", guard.resolveDataScope("empty"));
	}

	private static void authAs(String userId, String... authorities) {
		UserInfo user = new UserInfo(userId);
		user.setUserId(userId);
		user.setAuthorityList(new java.util.ArrayList<>(java.util.Arrays.asList(authorities)));
		user.setAuthorities(java.util.Arrays.stream(authorities)
			.map(SimpleGrantedAuthority::new)
			.collect(java.util.stream.Collectors.toSet()));
		SecurityContextHolder.getContext()
			.setAuthentication(new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities()));
	}

}
