package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.model.FileAcl;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;

/** t_file_acl 的基础查询；命中判定在 FilePermissionEvaluator 里统一完成 */
public interface FileAclMapper extends BaseMapper<FileAcl> {

}
