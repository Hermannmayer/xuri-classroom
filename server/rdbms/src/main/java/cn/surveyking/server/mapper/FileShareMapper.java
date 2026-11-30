package cn.surveyking.server.mapper;

import cn.surveyking.server.domain.model.FileShare;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;

/** t_file_share 的基础查询；下载计数用条件更新保证原子 */
public interface FileShareMapper extends BaseMapper<FileShare> {

}
