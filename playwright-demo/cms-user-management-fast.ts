import { chromium, Page } from 'playwright';
import { PlaywrightAgent } from '@midscene/web/playwright';
import 'dotenv/config';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MAX_RETRY_TIMES = 3;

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

    // 5. 跳转到最后一页
    console.log('步骤 11: 跳转到最后一页...');
    // 尝试多种分页按钮选择器
    const lastPageSelectors = [
      'button:has-text("尾页")',
      'li:has-text("尾页")',
      '.pagination button:last-child',
      '[aria-label*="last"]',
      'button[title*="最后"]'
    ];

    let clicked = false;
    for (const selector of lastPageSelectors) {
      try {
        await page.click(selector, { timeout: 2000 });
        clicked = true;
        console.log(`✓ 使用选择器: ${selector}`);
        break;
      } catch (e) {
        continue;
      }
    }

    if (!clicked) {
      console.log('⚠️ 未找到尾页按钮，可能已在最后一页');
    }
    await sleep(2000);

    // 6. 点击最后一行的修改按钮
    console.log('步骤 12: 点击最后一条数据的修改按钮...');
    // 尝试多种修改按钮选择器
    const editSelectors = [
      'table tbody tr:last-child button:has-text("修改")',
      'table tbody tr:last-child a:has-text("修改")',
      'table tbody tr:last-child button:has-text("编辑")',
      'table tbody tr:last-child a:has-text("编辑")',
      '[role="table"] [role="row"]:last-child button:has-text("修改")',
    ];

    clicked = false;
    for (const selector of editSelectors) {
      try {
        await page.click(selector, { timeout: 2000 });
        clicked = true;
        console.log(`✓ 使用选择器: ${selector}`);
        break;
      } catch (e) {
        continue;
      }
    }

    if (!clicked) {
      console.log('⚠️ 未找到修改按钮，尝试使用 AI...');
      await agent.aiAct('click on the edit/modify button of the last row in the table');
    }
    await sleep(2000);

    // 7. 修改用户昵称
    console.log('步骤 13: 修改用户昵称...');
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const timeString = `${hours}点${minutes}分`;
    
    console.log(`追加时间: ${timeString}`);

    // 尝试找到昵称输入框
    const nicknameSelectors = [
      'input[placeholder*="昵称"]',
      'input[name*="nickname"]',
      'input[name*="nickName"]',
      'label:has-text("昵称") + input',
      'label:has-text("昵称") ~ input',
    ];

    let nicknameInput = null;
    for (const selector of nicknameSelectors) {
      const input = page.locator(selector).first();
      if (await input.count() > 0) {
        nicknameInput = input;
        console.log(`✓ 找到昵称输入框: ${selector}`);
        break;
      }
    }

    if (nicknameInput) {
      // 获取当前值并追加时间
      const currentValue = await nicknameInput.inputValue();
      const newValue = `${currentValue}${timeString}`;
      await nicknameInput.fill(newValue);
      console.log(`✓ 昵称已更新: ${newValue}`);
    } else {
      console.log('⚠️ 未找到昵称输入框，使用 AI...');
      await agent.aiAct(`append "${timeString}" to the end of the user nickname field`);
    }
    await sleep(1000);

    // 8. 点击确定按钮
    console.log('步骤 14: 点击确定按钮...');
    const confirmSelectors = [
      'button:has-text("确定")',
      'button:has-text("确认")',
      'button:has-text("保存")',
      'button[type="submit"]',
      '.modal button.primary',
      '.dialog button.primary',
    ];

    clicked = false;
    for (const selector of confirmSelectors) {
      try {
        await page.click(selector, { timeout: 2000 });
        clicked = true;
        console.log(`✓ 使用选择器: ${selector}`);
        break;
      } catch (e) {
        continue;
      }
    }

    if (!clicked) {
      console.log('⚠️ 未找到确定按钮，尝试使用 AI...');
      await agent.aiAct('click on the confirm/OK button');
    }
    await sleep(2000);

    console.log('\n✅ 所有步骤完成！');

    await sleep(3000);
    await browser.close();
  })()
);
