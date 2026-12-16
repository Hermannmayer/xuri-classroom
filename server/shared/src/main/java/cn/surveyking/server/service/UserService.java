package cn.surveyking.server.service;

import cn.surveyking.server.core.common.PaginationResponse;
import cn.surveyking.server.domain.dto.*;
import org.springframework.security.core.userdetails.UserDetailsService;

import java.util.List;
import java.util.Set;





public interface UserService extends UserDetailsService {

	UserInfo loadUserById(String userId);

	PaginationResponse<UserView> getUsers(UserQuery query);

	void createUser(UserRequest request);

	void createSystemUser(UserRequest request);

	/** 班主任在班级管理里新增学员：角色固定为系统内置学员角色 */
	void createClassStudent(UserRequest request);

	/** 班级管理里编辑学员：只改姓名/手机/邮箱/状态/密码，不改角色与组 */
	void updateClassStudent(UserRequest request);

	/** 班级管理里删除学员账号（调用方先校验班级可见性） */
	void deleteClassStudent(String userId);

	/** 只读用户候选项（授权选人用），只返回 id/姓名/账号/组 */
	List<UserOptionView> listUserOptions(String keyword, String userType);

	void updateUser(UserRequest request);

	void updateUserProfile(String userId, UserProfileRequest request);

	/** 保存当前账号的界面缩放（只改 ui_zoom 一个字段） */
	void updateUiZoom(UserRequest request);

	/** 保存当前账号的主题（light / dark） */
	void updateUiTheme(UserRequest request);

	/** 保存当前账号的界面语言偏好（zh-CN / en-US） */
	void updateUiLocale(UserRequest request);

	void deleteUser(String id);

	boolean checkUsernameExist(String username);

	void updateUserPosition(UserRequest request);

	Set<String> getUserGroups(String userId);

	Set<String> getUsersByGroup(String groupId, String currentUser);

	List<UserInfo> selectUsers(SelectUserRequest request);

	void register(RegisterRequest request);

	/** 注册页可选的班级：只返回 dept_type=class、class_kind=teaching 且 allow_register=1 的节点 */
	List<RegisterClassView> getRegisterClasses();

	/** 注册入口可用性：全局总闸 + 是否有教学班开放注册 */
	RegisterOptionsView getRegisterOptions();

	List<RegisterRoleView> getRegisterRoles();

	UserOverview getUserOverviewData();

	void importUser(UserRequest request);

	PaginationResponse<MyTaskView> queryTask(MyTaskQuery query);

	void validateCaptcha(AuthRequest request);

	PaginationResponse<MyTaskView> queryHistoryTask(MyTaskQuery query);

}
