#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""旭日云课堂主干 API 冒烟脚本（零外部依赖，Python 3 标准库）。

用法：
  python scripts/dev/smoke-api.py --base http://127.0.0.1:7007 --skip-write
  python scripts/dev/smoke-api.py --base http://127.0.0.1:7007 --username admin --password <rsa-or-plain>
"""

from __future__ import annotations

import argparse
import http.cookiejar
import json
import sys
import urllib.error
import urllib.request


def request_json(opener: urllib.request.OpenerDirector, url: str, method: str = "GET", payload: dict | None = None) -> tuple[int, dict]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with opener.open(req, timeout=15) as resp:
            body = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(body) if body else {}
    except urllib.error.HTTPError as err:
        body = err.read().decode("utf-8", errors="replace")
        try:
            return err.code, json.loads(body) if body else {}
        except json.JSONDecodeError:
            return err.code, {"raw": body}


def assert_ok(cond: bool, msg: str) -> None:
    if not cond:
        print("✗ " + msg, file=sys.stderr)
        raise SystemExit(1)
    print("✓ " + msg)


def main() -> None:
    parser = argparse.ArgumentParser(description="旭日云课堂主干 API 冒烟")
    parser.add_argument("--base", default="http://127.0.0.1:7007", help="服务地址")
    parser.add_argument("--username", default="", help="管理员用户名")
    parser.add_argument("--password", default="", help="已加密或明文密码（仅在开启明文测试时）")
    parser.add_argument("--skip-write", action="store_true", help="仅执行只读健康与鉴权隔离探活")
    args = parser.parse_args()

    base = args.base.rstrip("/")
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

    status, sys_info = request_json(opener, f"{base}/api/system")
    assert_ok(status == 200 and sys_info.get("code") == 200, f"/api/system 健康检查 (HTTP {status})")

    v_status, ver = request_json(opener, f"{base}/api/system/version")
    assert_ok(v_status == 200 and ver.get("code") == 200, f"/api/system/version 探活 (HTTP {v_status})")

    me_status, me = request_json(opener, f"{base}/api/currentUser")
    me_code = me.get("code")
    assert_ok(me_status == 401 or me_code == 401 or (isinstance(me_code, int) and 40100 <= me_code < 40200),
              f"未登录访问 /api/currentUser 被拒绝 (HTTP {me_status}, code={me_code})")

    if args.skip_write or not (args.username and args.password):
        print("\n只读冒烟全部通过（未传账号或指定 --skip-write，跳过写闭环）。")
        return

    login_status, login = request_json(
        opener,
        f"{base}/api/public/login",
        method="POST",
        payload={"username": args.username, "password": args.password},
    )
    assert_ok(login_status == 200 and login.get("code") == 200, f"登录校验 (HTTP {login_status})")

    proj_status, projects = request_json(opener, f"{base}/api/project/list?current=1&pageSize=1")
    assert_ok(proj_status == 200 and projects.get("code") == 200, f"/api/project/list 权限校验 (HTTP {proj_status})")

    repo_status, repos = request_json(opener, f"{base}/api/repo/list?current=1&pageSize=1")
    assert_ok(repo_status == 200 and repos.get("code") == 200, f"/api/repo/list 权限校验 (HTTP {repo_status})")

    print("\nAPI 冒烟全部通过。")


if __name__ == "__main__":
    main()
