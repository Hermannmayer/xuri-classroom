package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.model.FileFolder;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;

/** t_file_folder 的基础查询；目录树的递归与路由由服务层负责 */
public interface FileFolderMapper extends BaseMapper<FileFolder> {

}
