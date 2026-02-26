import { chromium } from 'playwright';
import { PlaywrightAgent } from '@midscene/web/playwright';
import 'dotenv/config';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MAX_RETRY_TIMES = 3;

// 关闭弹窗函数
async function closePopup(page: any): Promise<void> {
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

Promise.resolve(
  (async () => {
    const browser = await chromium.launch({
      headless: false,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const page = await browser.newPage();
    await page.setViewportSize({ width: 1280, height: 768 });

    console.log('步骤 1: 打开 CMS 登录页面...');
    await page.goto('https://cms-test.ffff.team/', { waitUntil: 'networkidle' });

    // 初始化 Midscene agent（仅用于验证码识别）
    const agent = new PlaywrightAgent(page);

    // 使用原生 Playwright 选择器（速度快）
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
        await sleep(2000);
        await browser.close();
        return;
      }
    }

    console.log('需要输入验证码');
    let loginSuccess = false;
    let retryCount = 0;

    while (!loginSuccess && retryCount < MAX_RETRY_TIMES) {
      retryCount++;
      console.log(`\n=== 第 ${retryCount} 次尝试登录 ===`);

      try {
        // 只在验证码识别时使用 AI（这是必须的）
        console.log('步骤 6: AI 识别验证码...');
        const captchaCode = await agent.aiString(
          'What is the text/code shown in the captcha image?'
        );
        console.log(`识别到的验证码: ${captchaCode}`);

        // 使用原生 Playwright 输入验证码
        await captchaInput.clear();
        await captchaInput.fill(captchaCode);

        console.log('步骤 7: 点击登录...');
        await page.click('button:has-text("登录"), button[type="submit"]');
        await sleep(2000);

        // 检查是否登录成功（检查 URL 变化或特定元素）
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
            // 点击验证码图片刷新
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
    } else {
      // 登录成功后等待一下再关闭
      await sleep(2000);
    }

    await sleep(1000);
    await browser.close();
  })()
);
