// 管理员专属「关于与开源仓库」弹窗及链接条：严格仅在管理员权限界面按非白标状态渲染。
import { Button, Descriptions, Modal, Space, Tag } from 'antd';
import { BookOutlined, BugOutlined, GithubOutlined, RocketOutlined, StarOutlined } from '@ant-design/icons';
import { getOssLinks, OSS_META, type OssLinkItem } from '../config/ossMeta';

function linkIcon(key: OssLinkItem['key']) {
  switch (key) {
    case 'github':
      return <GithubOutlined />;
    case 'docs':
      return <BookOutlined />;
    case 'releases':
      return <RocketOutlined />;
    case 'issues':
      return <BugOutlined />;
    default:
      return <StarOutlined />;
  }
}

export function OssLinksRow({ compact = false }: { compact?: boolean }) {
  const links = getOssLinks();
  return (
    <Space size={compact ? 6 : 8} wrap>
      {links.map((item) => (
        <Button
          key={item.key}
          size="small"
          type={item.key === 'github' ? 'primary' : 'default'}
          ghost={item.key === 'github'}
          icon={linkIcon(item.key)}
          onClick={() => window.open(item.url, '_blank', 'noopener,noreferrer')}
        >
          {item.label}
        </Button>
      ))}
    </Space>
  );
}

interface AdminOssModalProps {
  open: boolean;
  onClose: () => void;
  version?: string;
}

export default function AdminOssModal({ open, onClose, version }: AdminOssModalProps) {
  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width={520}
      centered
      destroyOnHidden
      title={
        <Space size={8}>
          <span>关于 {OSS_META.projectName}</span>
          {version ? <Tag>v{version}</Tag> : null}
          <Tag color="blue">{OSS_META.license}</Tag>
        </Space>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 4 }}>
        <div style={{ fontSize: 12, color: 'var(--bp-text-soft)', lineHeight: 1.7 }}>
          本系统基于免费开源项目 <strong>{OSS_META.projectName}</strong> 构建，仅对系统管理员展示此开源归属信息，普通师生与答题者界面完全不可见。如果项目对你有帮助，欢迎去仓库点一个 Star 支持作者持续维护。
        </div>
        <Descriptions size="small" column={1} bordered>
          <Descriptions.Item label="项目作者">{OSS_META.author}</Descriptions.Item>
          <Descriptions.Item label="开源协议">{OSS_META.license}（请通过官方开源仓库获取，谨防倒卖）</Descriptions.Item>
          <Descriptions.Item label="GitHub 仓库">
            <a href={OSS_META.githubUrl} target="_blank" rel="noopener noreferrer">
              {OSS_META.githubUrl}
            </a>
          </Descriptions.Item>
          {OSS_META.giteeUrl.trim() ? (
            <Descriptions.Item label="Gitee 镜像">
              <a href={OSS_META.giteeUrl.trim()} target="_blank" rel="noopener noreferrer">
                {OSS_META.giteeUrl.trim()}
              </a>
            </Descriptions.Item>
          ) : null}
          <Descriptions.Item label="在线文档">
            <a href={OSS_META.docsUrl} target="_blank" rel="noopener noreferrer">
              {OSS_META.docsUrl}
            </a>
          </Descriptions.Item>
          <Descriptions.Item label="交流群（QQ）">{OSS_META.qqGroup}</Descriptions.Item>
        </Descriptions>
        <OssLinksRow />
      </div>
    </Modal>
  );
}
