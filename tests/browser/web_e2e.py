import os
import re
import sys
import time
from dataclasses import dataclass
from pathlib import Path

from playwright.sync_api import BrowserContext, ConsoleMessage, Page, Request, WebSocket, sync_playwright


PLAYER_URL = os.environ.get("PLAYER_WEB_URL", "http://127.0.0.1:4173")
ADMIN_URL = os.environ.get("ADMIN_WEB_URL", "http://127.0.0.1:4174")
ADMIN_USERNAME = os.environ.get("ADMIN_BOOTSTRAP_USERNAME", "release-admin")
ADMIN_PASSWORD = os.environ.get("ADMIN_BOOTSTRAP_PASSWORD", "local-admin-password")
EXPECTED_WS_URL = os.environ.get("EXPECTED_WS_URL")
ARTIFACT_DIR = Path(os.environ.get("BROWSER_ARTIFACT_DIR", "/tmp/cultivation-mud-browser-e2e"))
ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
for pattern in ("*.png", "*-diagnostics.txt", "*-trace.zip"):
    for artifact in ARTIFACT_DIR.glob(pattern):
        artifact.unlink()


@dataclass
class FlowDiagnostics:
    name: str
    context: BrowserContext
    page: Page
    errors: list[str]
    websocket_urls: list[str]
    websocket_events: list[str]
    failed_requests: list[str]


ACTIVE_FLOW: FlowDiagnostics | None = None


def attach_error_capture(
    page: Page,
    errors: list[str],
    websocket_urls: list[str],
    websocket_events: list[str],
    failed_requests: list[str],
) -> None:
    def console(message: ConsoleMessage) -> None:
        if message.type == "error":
            errors.append(f"console: {message.text}")

    def websocket_opened(websocket: WebSocket) -> None:
        websocket_urls.append(websocket.url)
        websocket_events.append(f"created: {websocket.url}")
        websocket.on(
            "socketerror",
            lambda error: websocket_events.append(f"socketerror: {websocket.url}: {error}"),
        )
        websocket.on("close", lambda *_: websocket_events.append(f"closed: {websocket.url}"))

    def request_failed(request: Request) -> None:
        failed_requests.append(
            f"{request.method} {request.url}: {request.failure or 'unknown failure'}"
        )

    page.on("console", console)
    page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))
    page.on("websocket", websocket_opened)
    page.on("requestfailed", request_failed)


def activate_diagnostics(
    name: str,
    context: BrowserContext,
    page: Page,
    errors: list[str],
    websocket_urls: list[str],
    websocket_events: list[str],
    failed_requests: list[str],
) -> None:
    global ACTIVE_FLOW
    context.tracing.start(screenshots=True, snapshots=True, sources=True)
    ACTIVE_FLOW = FlowDiagnostics(
        name=name,
        context=context,
        page=page,
        errors=errors,
        websocket_urls=websocket_urls,
        websocket_events=websocket_events,
        failed_requests=failed_requests,
    )


def complete_flow(context: BrowserContext) -> None:
    global ACTIVE_FLOW
    context.tracing.stop()
    context.close()
    ACTIVE_FLOW = None


def capture_active_failure(error: Exception) -> None:
    global ACTIVE_FLOW
    flow = ACTIVE_FLOW
    if flow is None:
        return

    def section(title: str, entries: list[str]) -> list[str]:
        return [title, *(f"- {entry}" for entry in entries)] if entries else [title, "- none"]

    lines = [
        f"flow: {flow.name}",
        f"url: {flow.page.url}",
        f"error: {error}",
        *section("console/page errors:", flow.errors),
        *section("websocket urls:", flow.websocket_urls),
        *section("websocket events:", flow.websocket_events),
        *section("failed requests:", flow.failed_requests),
    ]

    try:
        flow.page.screenshot(
            path=str(ARTIFACT_DIR / f"{flow.name}-failure.png"),
            full_page=True,
        )
    except Exception as screenshot_error:
        lines.append(f"screenshot error: {screenshot_error}")

    diagnostics = "\n".join(lines) + "\n"
    diagnostics_path = ARTIFACT_DIR / f"{flow.name}-diagnostics.txt"
    diagnostics_path.write_text(diagnostics, encoding="utf-8")
    print(diagnostics, file=sys.stderr)
    try:
        flow.context.tracing.stop(path=str(ARTIFACT_DIR / f"{flow.name}-trace.zip"))
    except Exception as trace_error:
        print(f"trace capture error: {trace_error}", file=sys.stderr)
    try:
        flow.context.close()
    except Exception:
        pass
    ACTIVE_FLOW = None


def inspect(page: Page, screenshot: str) -> None:
    page.wait_for_load_state("networkidle")
    page.screenshot(path=str(ARTIFACT_DIR / screenshot), full_page=True)
    assert page.locator("body").inner_text().strip(), "页面渲染为空"


def player_flow(browser) -> None:
    errors: list[str] = []
    websocket_urls: list[str] = []
    websocket_events: list[str] = []
    failed_requests: list[str] = []
    context = browser.new_context(
        viewport={"width": 1440, "height": 900},
        permissions=["clipboard-read", "clipboard-write"],
    )
    page = context.new_page()
    attach_error_capture(page, errors, websocket_urls, websocket_events, failed_requests)
    activate_diagnostics(
        "player",
        context,
        page,
        errors,
        websocket_urls,
        websocket_events,
        failed_requests,
    )
    page.goto(PLAYER_URL)
    inspect(page, "player-auth-desktop.png")
    page.get_by_role("heading", name="修真聊天群 MUD").wait_for()
    page.get_by_text("已连接", exact=True).wait_for()
    if EXPECTED_WS_URL:
        assert EXPECTED_WS_URL in websocket_urls, (
            f"玩家网页连接了非预期 WebSocket：expected={EXPECTED_WS_URL} "
            f"actual={sorted(set(websocket_urls))}"
        )

    suffix = str(int(time.time() * 1000))[-8:]
    account = f"web_{suffix}"
    character = f"网页修士{suffix[-4:]}"
    page.get_by_role("button", name="注册", exact=True).click()
    page.get_by_label("灵网账号").fill(account)
    page.get_by_label("角色名").fill(character)
    page.get_by_role("button", name="创建角色").click()

    dialog = page.get_by_role("dialog", name="恢复密钥仅显示一次")
    dialog.wait_for()
    secret = dialog.locator("code").inner_text().strip()
    assert len(secret) >= 16
    enter = dialog.get_by_role("button", name=re.compile("进入游戏"))
    assert enter.is_disabled()
    dialog.get_by_role("checkbox").check()
    assert enter.is_enabled()
    page.screenshot(path=str(ARTIFACT_DIR / "player-recovery-modal.png"), full_page=True)
    enter.click()

    page.get_by_role("heading", name="当前场景").wait_for()
    page.get_by_text(character).first.wait_for()
    page.get_by_text("长宁城·中心广场", exact=False).first.wait_for()
    page.get_by_role("button", name="载入九州地图").click()
    page.get_by_role("button", name="跳过引导").click()

    session_before = page.evaluate(
        "JSON.parse(localStorage.getItem('cultivation-mud-player-session-v2'))"
    )
    assert session_before["sessionToken"]
    all_storage = page.evaluate(
        "JSON.stringify({local: {...localStorage}, session: {...sessionStorage}})"
    )
    assert secret not in all_storage, "恢复密钥不得持久化到浏览器存储"

    page.get_by_role("button", name="地图", exact=True).click()
    map_region = page.get_by_role("region", name="交互地图")
    map_region.wait_for()
    map_region.get_by_role("heading", name="九州灵网地图").wait_for()
    page.screenshot(path=str(ARTIFACT_DIR / "player-map-desktop.png"), full_page=True)
    page.get_by_role("button", name="关闭地图").click()

    page.get_by_role("tab", name="背包", exact=True).click()
    page.get_by_label("搜索背包").wait_for()
    page.screenshot(path=str(ARTIFACT_DIR / "player-inventory-desktop.png"), full_page=True)
    page.get_by_role("tab", name="任务", exact=True).click()
    page.locator(".quest-tracker").wait_for()
    page.screenshot(path=str(ARTIFACT_DIR / "player-quests-desktop.png"), full_page=True)

    page.get_by_role("button", name="命令面板").click()
    palette = page.get_by_role("dialog", name="命令面板")
    palette.get_by_label("搜索命令").fill("leaderboard")
    palette.get_by_role("button", name=re.compile("leaderboard realm")).click()

    page.get_by_role("button", name="显示设置").click()
    settings = page.get_by_label("显示设置")
    settings.get_by_role("switch", name="高对比度").check()
    assert "high-contrast" in page.locator("html").get_attribute("class")
    settings.get_by_role("button", name="关闭设置").click()

    central_tabs = page.get_by_role("tablist", name="中央视图")
    central_tabs.get_by_role("tab", name="战斗", exact=True).click()
    page.get_by_label("战斗日志").wait_for()
    page.screenshot(path=str(ARTIFACT_DIR / "player-combat-desktop.png"), full_page=True)
    central_tabs.get_by_role("tab", name="灵网", exact=True).click()

    manifest = page.evaluate("fetch('/manifest.webmanifest').then(response => response.json())")
    assert manifest["display"] == "standalone"
    assert manifest["icons"], "PWA manifest 必须提供安装图标"
    command = page.get_by_label("游戏命令")
    command.fill("status")
    command.press("Enter")
    page.get_by_text("世俗货币", exact=False).first.wait_for()
    command.fill("season status")
    command.press("Enter")
    page.get_by_text("当前赛季：巡天问衡", exact=False).first.wait_for()
    page.screenshot(path=str(ARTIFACT_DIR / "player-game-desktop.png"), full_page=True)

    page.reload()
    page.wait_for_load_state("networkidle")
    page.get_by_role("heading", name="当前场景").wait_for()
    assert page.get_by_role("dialog", name="恢复密钥仅显示一次").count() == 0
    session_after = page.evaluate(
        "JSON.parse(localStorage.getItem('cultivation-mud-player-session-v2'))"
    )
    assert session_after["sessionToken"] != session_before["sessionToken"], "重连必须轮换浏览器会话令牌"

    page.set_viewport_size({"width": 390, "height": 844})
    page.get_by_role("navigation", name="移动端主视图").wait_for()
    page.get_by_role("button", name="灵网", exact=True).click()
    assert page.get_by_label("游戏命令").is_visible()
    page.get_by_role("button", name="角色", exact=True).click()
    viewport_width = page.evaluate("window.innerWidth")
    scroll_width = page.evaluate("document.documentElement.scrollWidth")
    offenders = page.evaluate(
        """() => Array.from(document.querySelectorAll('*')).map(element => {
          const rect = element.getBoundingClientRect();
          return { tag: element.tagName, className: element.className, left: rect.left, right: rect.right, width: rect.width };
        }).filter(item => item.right > window.innerWidth + 1 || item.left < -1).slice(0, 20)"""
    )
    assert scroll_width <= viewport_width, f"玩家移动页横向溢出：viewport={viewport_width} scroll={scroll_width} offenders={offenders}"
    page.screenshot(path=str(ARTIFACT_DIR / "player-game-mobile.png"), full_page=True)
    assert not errors, "玩家网页浏览器错误：" + " | ".join(errors)
    complete_flow(context)


def admin_flow(browser) -> None:
    errors: list[str] = []
    websocket_urls: list[str] = []
    websocket_events: list[str] = []
    failed_requests: list[str] = []
    context = browser.new_context(viewport={"width": 1440, "height": 900})
    page = context.new_page()
    attach_error_capture(page, errors, websocket_urls, websocket_events, failed_requests)
    activate_diagnostics(
        "admin",
        context,
        page,
        errors,
        websocket_urls,
        websocket_events,
        failed_requests,
    )
    page.goto(ADMIN_URL)
    inspect(page, "admin-login-desktop.png")
    page.get_by_role("heading", name="管理与运营控制台").wait_for()
    page.get_by_label("管理员账号").fill(ADMIN_USERNAME)
    page.get_by_label("密码").fill(ADMIN_PASSWORD)
    page.get_by_role("button", name="安全登录").click()
    page.get_by_role("heading", name="运行总览").wait_for()
    page.get_by_text("服务状态").wait_for()
    page.screenshot(path=str(ARTIFACT_DIR / "admin-dashboard-desktop.png"), full_page=True)

    page.get_by_role("button", name="内容包", exact=True).click()
    page.get_by_role("heading", name="内容包安装").wait_for()
    page.get_by_label("内容包 JSON").fill("not-json")
    page.get_by_role("button", name=re.compile("上传预检")).click()
    assert "有效的内容包 JSON 对象" in page.get_by_role("alert").inner_text()

    page.get_by_role("button", name="赛季运营", exact=True).click()
    page.get_by_role("heading", name="赛季结算与切换").wait_for()
    page.get_by_text("v15_celestial_ladder", exact=True).first.wait_for()
    page.screenshot(path=str(ARTIFACT_DIR / "admin-seasons-desktop.png"), full_page=True)

    page.get_by_role("button", name="运营日历", exact=True).click()
    page.get_by_role("heading", name="运营日历").wait_for()
    page.get_by_label("事件定义").wait_for()
    page.screenshot(path=str(ARTIFACT_DIR / "admin-calendar-desktop.png"), full_page=True)

    page.get_by_role("button", name="内容发布", exact=True).click()
    page.get_by_role("heading", name="内容灰度发布").wait_for()
    page.get_by_label("版本 checksum").wait_for()
    page.screenshot(path=str(ARTIFACT_DIR / "admin-rollouts-desktop.png"), full_page=True)

    page.get_by_role("button", name="风险治理", exact=True).click()
    page.get_by_role("heading", name="运营风险治理").wait_for()
    page.get_by_role("button", name="运行扫描").wait_for()
    page.screenshot(path=str(ARTIFACT_DIR / "admin-risk-desktop.png"), full_page=True)

    page.get_by_role("button", name="宗门治理", exact=True).click()
    page.get_by_role("heading", name="宗门治理").wait_for()
    page.get_by_text(re.compile("没有宗门记录|ACTIVE|SUSPENDED")).first.wait_for()

    page.get_by_role("button", name="账号与角色", exact=True).click()
    page.get_by_role("heading", name="账号与角色").wait_for()
    first_ban = page.get_by_role("button", name="封禁", exact=True).first
    first_ban.wait_for()
    first_ban.click()
    dialog = page.get_by_role("dialog")
    confirmation = dialog.get_by_label("目标确认")
    target = confirmation.get_attribute("placeholder")
    assert target
    confirm = dialog.get_by_role("button", name="确认执行")
    confirmation.fill(target)
    dialog.get_by_label("操作原因").fill("浏览器确认流程验证")
    assert confirm.is_enabled()
    dialog.get_by_role("button", name="取消").click()

    first_mute = page.get_by_role("button", name="禁言", exact=True).first
    first_mute.click()
    audit_dialog = page.get_by_role("dialog")
    audit_confirmation = audit_dialog.get_by_label("目标确认")
    audit_target = audit_confirmation.get_attribute("placeholder")
    assert audit_target
    audit_confirmation.fill(audit_target)
    audit_dialog.get_by_label("操作原因").fill("浏览器审计流程验证")
    audit_dialog.get_by_role("button", name="确认执行").click()
    audit_dialog.wait_for(state="hidden")

    page.set_viewport_size({"width": 390, "height": 844})
    page.get_by_role("button", name="打开工作区").click()
    page.get_by_role("button", name="审计日志", exact=True).click()
    page.get_by_role("heading", name="管理审计").wait_for()
    page.locator("tbody tr").first.wait_for()
    viewport_width = page.evaluate("window.innerWidth")
    scroll_width = page.evaluate("document.documentElement.scrollWidth")
    offenders = page.evaluate(
        """() => Array.from(document.querySelectorAll('*')).map(element => {
          const rect = element.getBoundingClientRect();
          return { tag: element.tagName, className: element.className, left: rect.left, right: rect.right, width: rect.width };
        }).filter(item => item.right > window.innerWidth + 1 || item.left < -1).slice(0, 20)"""
    )
    assert scroll_width <= viewport_width, f"管理移动页横向溢出：viewport={viewport_width} scroll={scroll_width} offenders={offenders}"
    page.screenshot(path=str(ARTIFACT_DIR / "admin-audit-mobile.png"), full_page=True)
    assert not errors, "管理网页浏览器错误：" + " | ".join(errors)
    complete_flow(context)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True)
    try:
        player_flow(browser)
        admin_flow(browser)
    except Exception as error:
        capture_active_failure(error)
        raise
    finally:
        browser.close()

print(f"BROWSER_E2E_OK artifacts={ARTIFACT_DIR}")
