// 系统设置「存储与上传限制」页签：统一配置整站/公开/分档上传大小上限、图片压缩策略与空间占用。
import { Alert, Button } from 'antd';
import { useNavigate } from 'react-router-dom';
import StoragePolicyPanel from '../../../features/storage/StoragePolicyPanel';
import type { SettingTabProps } from './settingShared';

export default function SettingStorageTab({ canUpdate, onDirtyChange }: SettingTabProps) {
  const navigate = useNavigate();

  return (
    <>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        title="外部对象存储（OSS / COS / MinIO）挂载与外链已集成在「文件管理」"
        description="如需挂载外部存储桶、添加视频外链或清理回收站，可直接前往文件管理操作。"
        action={
          <Button size="small" onClick={() => navigate('/file')}>
            打开文件管理
          </Button>
        }
      />
      <StoragePolicyPanel defaultTab="policy" canUpdate={canUpdate} onDirtyChange={onDirtyChange} />
    </>
  );
}
