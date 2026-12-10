import { Button, Result } from 'antd';
import { useNavigate } from 'react-router-dom';

/** 一期占位：保持路由与菜单可点，避免整棵路由树联调时报 404 */
export default function Placeholder({ title, public: isPublic }: { title: string; public?: boolean }) {
  const navigate = useNavigate();
  const isNotFound = title === '页面不存在';
  return (
    <Result
      status={isNotFound ? '404' : 'info'}
      title={title}
      subTitle={isNotFound ? '您访问的页面不存在或已移动' : isPublic ? '公开页面暂未开放' : '当前页面暂不可用'}
      extra={
        !isPublic && (
          <Button type="primary" onClick={() => navigate('/home')}>
            回到首页
          </Button>
        )
      }
    />
  );
}
