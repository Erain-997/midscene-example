import { chromium, Page } from 'playwright';
import { PlaywrightAgent } from '@midscene/web/playwright';
import 'dotenv/config';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MAX_RETRY_TIMES = 3;
const SEARCH_USERNAME = '子游-自动化专属'; // 要搜索的用户名

// 关闭弹窗函数
async function closePopup(page: Page): Promise<void> {
  console.log('检查并关闭弹窗...');
  
  // 常见的弹窗关闭按钮选择器
  const closeSelectors = [
    // 关闭按钮文本
    'button:has-text("关闭")',
    'button:has-text("取消")',
    'button:has-text("我知道了")',
    'button:has-text("确定")',
    'button:has-text("×")',
    'button:has-text("✕")',
    // 关闭图标
    '.close',
    '.modal-close',
    '.dialog-close',
    '.popup-close',
    '[class*="close"]',
    // 通用关闭按钮
    '.ant-modal-close',
    '.el-dialog__close',
    '.ivu-modal-close',
    // aria 标签
    '[aria-label="Close"]',
    '[aria-label="关闭"]',
    // 遮罩层（点击遮罩关闭）
    '.modal-mask',
    '.dialog-mask',
    '.overlay',
  ];

  for (const selector of closeSelectors) {
    try {
      const element = page.locator(selector).first();
      if (await element.isVisible({ timeout: 1000 })) {
        await element.click({ timeout: 2000 });
        console.log(`✓ 已关闭弹窗，使用选择器: ${selector}`);
        await sleep(500);
        return;
      }
    } catch (e) {
      // 继续尝试下一个选择器
      continue;
    }
  }

  // 尝试按 ESC 键关闭
  try {
    await page.keyboard.press('Escape');
    await sleep(500);
    console.log('✓ 已尝试按 ESC 键关闭弹窗');
  } catch (e) {
    console.log('⚠️ 未找到弹窗或弹窗已关闭');
  }
}

// 登录函数（复用 cms-login-fast 的逻辑）
async function loginToCMS(page: Page, agent: PlaywrightAgent): Promise<boolean> {
  console.log('步骤 1: 打开 CMS 登录页面...');
  await page.goto('https://cms-test.ffff.team/', { waitUntil: 'networkidle' });

  console.log('步骤 2: 点击密码登录...');
  await page.click('text=密码登陆').catch(() => console.log('已在密码登录页面'));
  await sleep(500);

  console.log('步骤 3: 输入用户名...');
  await page.fill('input[placeholder*="用户名"], input[type="text"]', '子游-所有角色');

  console.log('步骤 4: 输入密码...');
  await page.fill('input[placeholder*="密码"], input[type="password"]', '66666');

  // 检查是否需要验证码
  console.log('步骤 5: 检查是否需要验证码...');
  const captchaInput = page.locator('input[placeholder*="验证码"], input.captcha-input').first();
  const hasCaptcha = await captchaInput.count() > 0 && await captchaInput.isVisible().catch(() => false);

  if (!hasCaptcha) {
    console.log('✓ 无需验证码，直接登录');
    await page.click('button:has-text("登 录"), button[type="submit"]');
    await sleep(2000);

    const currentUrl = page.url();
    const hasMenu = await page.locator('.menu, .sidebar, nav').count() > 0;
    
    if (!currentUrl.includes('login') || hasMenu) {
      console.log('✅ 登录成功！');
      await sleep(1000);
      await closePopup(page);
      return true;
    }
  }

  console.log('需要输入验证码');
  let loginSuccess = false;
  let retryCount = 0;

  while (!loginSuccess && retryCount < MAX_RETRY_TIMES) {
    retryCount++;
    console.log(`\n=== 第 ${retryCount} 次尝试登录 ===`);

    try {
      // 只在验证码识别时使用 AI
      console.log('步骤 6: AI 识别验证码...');
      const captchaCode = await agent.aiString(
        'What is the text/code shown in the captcha image?'
      );
      console.log(`识别到的验证码: ${captchaCode}`);

      await captchaInput.clear();
      await captchaInput.fill(captchaCode);

      console.log('步骤 7: 点击登录...');
      await page.click('button:has-text("登录"), button[type="submit"]');
      await sleep(2000);

      const currentUrl = page.url();
      const hasMenu = await page.locator('.menu, .sidebar, nav').count() > 0;
      
      if (!currentUrl.includes('login') || hasMenu) {
        loginSuccess = true;
        console.log('✅ 登录成功！');
        
        // 关闭登录后的弹窗
        await sleep(1000);
        await closePopup(page);
      } else {
        console.log('❌ 登录失败，验证码可能错误');
        
        if (retryCount < MAX_RETRY_TIMES) {
          await page.click('img[src*="captcha"], .captcha-img').catch(() => {});
          await sleep(800);
        }
      }
    } catch (error) {
      console.error(`第 ${retryCount} 次尝试出错:`, error);
      if (retryCount < MAX_RETRY_TIMES) {
        await sleep(1000);
      }
    }
  }

  if (!loginSuccess) {
    console.log(`\n❌ 登录失败！已重试 ${MAX_RETRY_TIMES} 次`);
  }

  return loginSuccess;
}

Promise.resolve(
  (async () => {
    const browser = await chromium.launch({
      headless: false,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const page = await browser.newPage();
    await page.setViewportSize({ width: 1280, height: 768 });

    const agent = new PlaywrightAgent(page);

    // 登录
    const isLoggedIn = await loginToCMS(page, agent);
    if (!isLoggedIn) {
      console.log('登录失败，退出程序');
      await browser.close();
      return;
    }

    await sleep(2000);

    // 2. 在左侧菜单栏中滚动到底部
    console.log('\n步骤 8: 滚动左侧菜单至底部...');
    const menuBar = page.locator('.sidebar, .menu, aside, nav').first();
    await menuBar.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    }).catch(() => {
      // 如果找不到侧边栏，尝试滚动整个页面
      page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    });
    await sleep(1000);

    // 3. 点击系统管理
    console.log('步骤 9: 点击系统管理...');
    await page.click('text=系统管理, [title*="系统管理"]').catch(async () => {
      // 备用选择器
      await page.click('span:has-text("系统管理")');
    });
    await sleep(1000);

    // 4. 点击用户管理
    console.log('步骤 10: 点击用户管理...');
    await page.click('text=用户管理, [title*="用户管理"]').catch(async () => {
      await page.click('span:has-text("用户管理")');
    });
    await sleep(2000);

    // 等待表格加载
    console.log('等待用户列表加载...');
    await page.waitForSelector('table, .table, [role="table"]', { timeout: 10000 });
    await sleep(1000);

    // 5. 搜索用户
    console.log(`\n步骤 11: 搜索用户 "${SEARCH_USERNAME}"...`);
    
    // 尝试多种搜索输入框选择器
    const searchInputSelectors = [
      'input[placeholder*="用户名"]',
      'input[placeholder*="姓名"]',
      'input[placeholder*="名称"]',
      'input[placeholder*="搜索"]',
      'input[placeholder*="查询"]',
      'input[name*="name"]',
      'input[name*="username"]',
      'input[type="search"]',
      '.search-input input',
      '.search-box input',
      'form input[type="text"]:first-child',
    ];

    let searchInput = null;
    for (const selector of searchInputSelectors) {
      const input = page.locator(selector).first();
      if (await input.count() > 0 && await input.isVisible().catch(() => false)) {
        searchInput = input;
        console.log(`✓ 找到搜索输入框: ${selector}`);
        break;
      }
    }

    if (searchInput) {
      // 清空输入框并输入搜索关键词
      await searchInput.clear();
      await searchInput.fill(SEARCH_USERNAME);
      console.log(`✓ 已输入搜索关键词: ${SEARCH_USERNAME}`);
      await sleep(500);
    } else {
      console.log('⚠️ 未找到搜索输入框，尝试使用 AI...');
      await agent.aiAct(`type "${SEARCH_USERNAME}" in the search input field for username`);
      await sleep(500);
    }

    // 6. 点击搜索按钮
    console.log('步骤 12: 点击搜索按钮...');
    const searchButtonSelectors = [
      'button:has-text("搜索")',
      'button:has-text("查询")',
      'button:has-text("Search")',
      'button[type="submit"]',
      '.search-button',
      '.btn-search',
      'button.primary:has-text("搜")',
      'button.ant-btn-primary:has-text("搜")',
      'button.el-button--primary:has-text("搜")',
      // 如果搜索按钮在表单中
      'form button[type="submit"]',
      'form button:first-of-type',
    ];

    let clicked = false;
    for (const selector of searchButtonSelectors) {
      try {
        const button = page.locator(selector).first();
        if (await button.isVisible({ timeout: 1000 })) {
          await button.click();
          clicked = true;
          console.log(`✓ 点击搜索按钮，使用选择器: ${selector}`);
          break;
        }
      } catch (e) {
        continue;
      }
    }

    if (!clicked) {
      // 尝试按 Enter 键搜索
      console.log('⚠️ 未找到搜索按钮，尝试按 Enter 键...');
      if (searchInput) {
        await searchInput.press('Enter');
      } else {
        await page.keyboard.press('Enter');
      }
    }
    
    // 等待搜索结果加载
    await sleep(2000);
    console.log('✓ 搜索完成，等待结果加载...');

    // 7. 点击搜索结果中的修改按钮
    console.log('步骤 13: 点击搜索结果中的修改按钮...');
    
    // 先验证是否有搜索结果
    const hasResults = await page.locator('table tbody tr, [role="table"] [role="row"]').count() > 0;
    if (!hasResults) {
      console.log('⚠️ 未找到搜索结果，可能用户不存在');
    } else {
      console.log('✓ 找到搜索结果');
    }
    
    // 尝试多种修改按钮选择器
    const editSelectors = [
      // 第一行的修改按钮（搜索结果通常只有一条或显示在第一行）
      'table tbody tr:first-child button:has-text("修改")',
      'table tbody tr:first-child a:has-text("修改")',
      'table tbody tr:first-child button:has-text("编辑")',
      'table tbody tr:first-child a:has-text("编辑")',
      // 任意行的修改按钮（如果只有一条结果）
      'table tbody tr button:has-text("修改")',
      'table tbody tr a:has-text("修改")',
      'table tbody tr button:has-text("编辑")',
      'table tbody tr a:has-text("编辑")',
      // 通用选择器
      '[role="table"] [role="row"] button:has-text("修改")',
      '.table-row button:has-text("修改")',
      // 操作列中的按钮
      'td.action button:first-child',
      'td:last-child button:first-child',
    ];

    clicked = false;
    for (const selector of editSelectors) {
      try {
        const button = page.locator(selector).first();
        if (await button.isVisible({ timeout: 2000 })) {
          await button.click();
          clicked = true;
          console.log(`✓ 点击修改按钮，使用选择器: ${selector}`);
          break;
        }
      } catch (e) {
        continue;
      }
    }

    if (!clicked) {
      console.log('⚠️ 未找到修改按钮，尝试使用 AI...');
      await agent.aiAct('click on the edit/modify button in the first row of the search result');
    }
    await sleep(2000);

    // 验证弹窗是否打开
    console.log('验证编辑弹窗是否打开...');
    const modalSelectors = [
      '.modal',
      '.dialog',
      '.ant-modal',
      '.el-dialog',
      '.ivu-modal',
      '[role="dialog"]',
      '.popup',
    ];

    let modalVisible = false;
    for (const selector of modalSelectors) {
      try {
        const modal = page.locator(selector).first();
        await modal.waitFor({ state: 'visible', timeout: 3000 });
        modalVisible = true;
        console.log(`✓ 弹窗已打开: ${selector}`);
        break;
      } catch (e) {
        continue;
      }
    }

    if (!modalVisible) {
      console.log('⚠️ 未检测到弹窗，可能需要等待更长时间');
      await sleep(1000);
    }

    // 7. 修改用户昵称
    console.log('步骤 14: 修改用户昵称...');
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const timeString = `${hours}点${minutes}分`;
    
    console.log(`追加时间: ${timeString}`);

    // 等待弹窗出现
    await sleep(1000);

    // 尝试找到弹窗中的昵称输入框（优先查找弹窗内的元素）
    const nicknameSelectors = [
      // 在弹窗/对话框/模态框中查找
      '.modal input[placeholder*="昵称"]',
      '.dialog input[placeholder*="昵称"]',
      '.ant-modal input[placeholder*="昵称"]',
      '.el-dialog input[placeholder*="昵称"]',
      '.ivu-modal input[placeholder*="昵称"]',
      
      '.modal input[name*="nickname"]',
      '.dialog input[name*="nickname"]',
      '.ant-modal input[name*="nickname"]',
      '.el-dialog input[name*="nickname"]',
      
      // 通过 label 定位（在弹窗中）
      '.modal label:has-text("昵称") + input',
      '.dialog label:has-text("昵称") + input',
      '.ant-modal label:has-text("昵称") + input',
      '.el-dialog label:has-text("昵称") + input',
      
      '.modal label:has-text("昵称") ~ input',
      '.dialog label:has-text("昵称") ~ input',
      
      // 表单中的昵称字段（在弹窗中）
      '.modal form input[placeholder*="昵称"]',
      '.dialog form input[placeholder*="昵称"]',
      '.ant-modal-body input[placeholder*="昵称"]',
      '.el-dialog__body input[placeholder*="昵称"]',
      
      // 通用弹窗选择器
      '[role="dialog"] input[placeholder*="昵称"]',
      '[role="dialog"] input[name*="nickname"]',
    ];

    let nicknameInput = null;
    for (const selector of nicknameSelectors) {
      const input = page.locator(selector).first();
      if (await input.count() > 0 && await input.isVisible().catch(() => false)) {
        nicknameInput = input;
        console.log(`✓ 找到弹窗中的昵称输入框: ${selector}`);
        break;
      }
    }

    if (nicknameInput) {
      // 获取当前值并追加时间
      const currentValue = await nicknameInput.inputValue();
      console.log(`当前昵称: ${currentValue}`);
      
      const newValue = `${currentValue}${timeString}`;
      await nicknameInput.fill(newValue);
      console.log(`✓ 昵称已更新: ${newValue}`);
    } else {
      console.log('⚠️ 未找到弹窗中的昵称输入框，尝试使用 AI...');
      await agent.aiAct(`append "${timeString}" to the end of the user nickname field in the modal/dialog`);
    }
    await sleep(1000);

    // 8. 点击确定按钮
    console.log('步骤 15: 点击弹窗中的确定按钮...');
    const confirmSelectors = [
      // 在弹窗中查找确定按钮
      '.modal button:has-text("确定")',
      '.dialog button:has-text("确定")',
      '.ant-modal button:has-text("确定")',
      '.el-dialog button:has-text("确定")',
      '.ivu-modal button:has-text("确定")',
      
      '.modal button:has-text("确认")',
      '.dialog button:has-text("确认")',
      '.ant-modal button:has-text("确认")',
      
      '.modal button:has-text("保存")',
      '.dialog button:has-text("保存")',
      '.ant-modal button:has-text("保存")',
      
      // 弹窗底部按钮
      '.modal-footer button.primary',
      '.dialog-footer button.primary',
      '.ant-modal-footer button.ant-btn-primary',
      '.el-dialog__footer button.el-button--primary',
      
      // 提交按钮
      '.modal button[type="submit"]',
      '.dialog button[type="submit"]',
      '.ant-modal button[type="submit"]',
      
      // 通用弹窗选择器
      '[role="dialog"] button:has-text("确定")',
      '[role="dialog"] button:has-text("确认")',
      '[role="dialog"] button:has-text("保存")',
      '[role="dialog"] button[type="submit"]',
    ];

    clicked = false;
    for (const selector of confirmSelectors) {
      try {
        const button = page.locator(selector).first();
        if (await button.isVisible({ timeout: 2000 })) {
          await button.click();
          clicked = true;
          console.log(`✓ 点击确定按钮，使用选择器: ${selector}`);
          break;
        }
      } catch (e) {
        continue;
      }
    }

    if (!clicked) {
      console.log('⚠️ 未找到弹窗中的确定按钮，尝试使用 AI...');
      await agent.aiAct('click on the confirm/OK/save button in the modal/dialog');
    }
    await sleep(2000);

    // 验证弹窗是否关闭（表示操作成功）
    console.log('验证操作是否成功...');
    let modalClosed = true;
    for (const selector of modalSelectors) {
      const modal = page.locator(selector).first();
      if (await modal.isVisible().catch(() => false)) {
        modalClosed = false;
        break;
      }
    }

    if (modalClosed) {
      console.log('✓ 弹窗已关闭，修改操作可能已成功');
    } else {
      console.log('⚠️ 弹窗仍然打开，可能需要检查是否有错误提示');
    }

    console.log('\n✅ 所有步骤完成！');

    await sleep(3000);
    await browser.close();
  })()
);
