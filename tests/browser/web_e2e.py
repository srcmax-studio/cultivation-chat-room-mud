import os
import re
import time
from pathlib import Path

from playwright.sync_api import ConsoleMessage, Page, sync_playwright


PLAYER_URL = os.environ.get("PLAYER_WEB_URL", "http://127.0.0.1:4173")
ADMIN_URL = os.environ.get("ADMIN_WEB_URL", "http://127.0.0.1:4174")
ADMIN_USERNAME = os.environ.get("ADMIN_BOOTSTRAP_USERNAME", "release-admin")
ADMIN_PASSWORD = os.environ.get("ADMIN_BOOTSTRAP_PASSWORD", "local-admin-password")
ARTIFACT_DIR = Path(os.environ.get("BROWSER_ARTIFACT_DIR", "/tmp/cultivation-mud-browser-e2e"))
ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)


def attach_error_capture(page: Page, errors: list[str]) -> None:
    def console(message: ConsoleMessage) -> None:
        if message.type == "error":
            errors.append(f"console: {message.text}")

    page.on("console", console)
    page.on("pageerror", lambda error: errors.append(f"pageerror: {error}"))


def inspect(page: Page, screenshot: str) -> None:
    page.wait_for_load_state("networkidle")
    page.screenshot(path=str(ARTIFACT_DIR / screenshot), full_page=True)
    assert page.locator("body").inner_text().strip(), "页面渲染为空"


def player_flow(browser) -> None:
    errors: list[str] = []
    context = browser.new_context(
        viewport={"width": 1440, "height": 900},
        permissions=["clipboard-read", "clipboard-write"],
    )
    page = context.new_page()
    attach_error_capture(page, errors)
    page.goto(PLAYER_URL)
    inspect(page, "player-auth-desktop.png")
    page.get_by_role("heading", name="修真聊天群 MUD").wait_for()
    page.get_by_text("已连接", exact=True).wait_for()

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
    command = page.get_by_label("游戏命令")
    command.fill("status")
    command.press("Enter")
    page.get_by_text("世俗货币", exact=False).first.wait_for()
    page.screenshot(path=str(ARTIFACT_DIR / "player-game-desktop.png"), full_page=True)

    page.reload()
    page.wait_for_load_state("networkidle")
    page.get_by_role("heading", name="当前场景").wait_for()
    assert page.get_by_role("dialog", name="恢复密钥仅显示一次").count() == 0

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
    context.close()


def admin_flow(browser) -> None:
    errors: list[str] = []
    context = browser.new_context(viewport={"width": 1440, "height": 900})
    page = context.new_page()
    attach_error_capture(page, errors)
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
    page.get_by_role("heading", name="内容包生命周期").wait_for()
    page.get_by_label("内容包 JSON").fill("not-json")
    page.get_by_role("button", name=re.compile("上传预检")).click()
    assert "有效的内容包 JSON 对象" in page.get_by_role("alert").inner_text()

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

    page.set_viewport_size({"width": 390, "height": 844})
    page.get_by_role("button", name="打开工作区").click()
    page.get_by_role("button", name="审计日志", exact=True).click()
    page.get_by_role("heading", name="管理审计").wait_for()
    page.locator("tbody tr").first.wait_for()
    page.screenshot(path=str(ARTIFACT_DIR / "admin-audit-mobile.png"), full_page=True)
    assert not errors, "管理网页浏览器错误：" + " | ".join(errors)
    context.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True)
    try:
        player_flow(browser)
        admin_flow(browser)
    finally:
        browser.close()

print(f"BROWSER_E2E_OK artifacts={ARTIFACT_DIR}")
