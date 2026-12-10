package cn.surveyking.server.core.lock;

import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.function.Supplier;

/** 基于 MySQL 会话级 GET_LOCK / RELEASE_LOCK 的分布式锁默认实现 */
@Component
@ConditionalOnMissingBean(DistributedLock.class)
@RequiredArgsConstructor
public class MysqlDistributedLock implements DistributedLock {

	private final DataSource dataSource;

	@Override
	public <T> T withLock(String lockName, int waitSeconds, Supplier<T> action) {
		try (Connection conn = dataSource.getConnection()) {
			if (!acquire(conn, lockName, waitSeconds)) {
				throw new IllegalStateException("获取分布式锁超时：" + lockName);
			}
			try {
				return action.get();
			}
			finally {
				release(conn, lockName);
			}
		}
		catch (SQLException e) {
			throw new IllegalStateException("分布式锁操作失败：" + e.getMessage(), e);
		}
	}

	@Override
	public boolean tryRunWithLock(String lockName, int waitSeconds, Runnable action) {
		try (Connection conn = dataSource.getConnection()) {
			if (!acquire(conn, lockName, waitSeconds)) {
				return false;
			}
			try {
				action.run();
				return true;
			}
			finally {
				release(conn, lockName);
			}
		}
		catch (SQLException e) {
			return false;
		}
	}

	private boolean acquire(Connection conn, String lockName, int waitSeconds) throws SQLException {
		try (PreparedStatement ps = conn.prepareStatement("SELECT GET_LOCK(?, ?)")) {
			ps.setString(1, lockName);
			ps.setInt(2, Math.max(waitSeconds, 0));
			try (ResultSet rs = ps.executeQuery()) {
				return rs.next() && rs.getObject(1) != null && rs.getInt(1) == 1;
			}
		}
	}

	private void release(Connection conn, String lockName) {
		try (PreparedStatement ps = conn.prepareStatement("SELECT RELEASE_LOCK(?)")) {
			ps.setString(1, lockName);
			ps.executeQuery();
		}
		catch (SQLException ignored) {
		}
	}

}
