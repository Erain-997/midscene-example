import { chromium } from 'playwright';
import { PlaywrightAgent } from '@midscene/web/playwright';
import 'dotenv/config';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MAX_RETRY_TIMES = 3;

Promise.resolve(
  (async () => {
    const browser = await chromium.launch({
      headless: false,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const page = await browser.newPage();
    await page.setViewportSize({ width: 1280, height: 768 });

    console.log('打开登录页面...');
    await page.goto('https://cms-test.ffff.team/', { waitUntil: 'domcontentloaded' });
    await sleep(2000);

    const agent = new PlaywrightAgent(page);

    // 合并多个操作到一个 AI 调用中（减少 AI 调用次数）
    console.log('执行登录操作...');
    await agent.aiAct('点击密码登录，输入用户名"子游-所有角色"，输入密码"66666"');

    let loginSuccess = false;
    let retryCount = 0;

    while (!loginSuccess && retryCount < MAX_RETRY_TIMES) {
      retryCount++;
      console.log(`\n第 ${retryCount} 次尝试`);

      try {
        // AI 识别验证码
        const captchaCode = await agent.aiString('验证码图片中的文字是什么？');
        console.log(`验证码: ${captchaCode}`);

        // 合并输入验证码和点击登录
        if (retryCount > 1) {
          await agent.aiAct(`清空验证码输入框，输入"${captchaCode}"，点击登录按钮`);
        } else {
          await agent.aiAct(`输入验证码"${captchaCode}"，点击登录按钮`);
        }

        await sleep(2000);

        // 简化登录检查
        const url = page.url();
        if (!url.includes('login')) {
          loginSuccess = true;
          console.log('✅ 登录成功');
        } else {
          console.log('❌ 失败，重试');
          if (retryCount < MAX_RETRY_TIMES) {
            await agent.aiAct('点击验证码图片刷新');
            await sleep(500);
          }
        }
      } catch (error) {
        console.error('出错:', error);
      }
    }

    await sleep(2000);
    await browser.close();
  })()
);
