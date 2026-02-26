import { chromium } from 'playwright';
import { PlaywrightAgent } from '@midscene/web/playwright';
import 'dotenv/config'; // read environment variables from .env file

const sleep = (ms: number | undefined) => new Promise((r) => setTimeout(r, ms));

const MAX_RETRY_TIMES = 3; // 最大重试次数

Promise.resolve(
  (async () => {
    const browser = await chromium.launch({
      headless: false, // 设置为 false 以便观察浏览器操作
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const page = await browser.newPage();
    await page.setViewportSize({
      width: 1280,
      height: 768,
    });

    // 1. 打开登录页面
    console.log('步骤 1: 打开 CMS 登录页面...');
    await page.goto('https://cms-test.ffff.team/');
    
    await sleep(4000);

    // 初始化 Midscene agent
    const agent = new PlaywrightAgent(page);
    await agent.aiAct('点击密码登录');
    // 2. 输入用户名
    console.log('步骤 2: 输入用户名...');
    await agent.aiAct('type "子游-所有角色" in the username field');
    // await sleep(1000);

    // 3. 输入密码
    console.log('步骤 3: 输入密码...');
    await agent.aiAct('type "66666" in the password field');
    // await sleep(1000);

    // 4. 验证码识别与登录重试逻辑
    let loginSuccess = false;
    let retryCount = 0;

    while (!loginSuccess && retryCount < MAX_RETRY_TIMES) {
      retryCount++;
      console.log(`\n=== 第 ${retryCount} 次尝试登录 ===`);

      try {
        // 识别验证码
        console.log('步骤 4: 识别验证码图片...');
        const captchaCode = await agent.aiString(
          'What is the text/code shown in the captcha image on the right side of the verification code input field?'
        );
        console.log(`识别到的验证码: ${captchaCode}`);

        // 清空验证码输入框（如果是重试）
        if (retryCount > 1) {
          console.log('清空验证码输入框...');
          await agent.aiAct('clear the verification code input field');
          await sleep(500);
        }

        // 输入验证码
        console.log('步骤 5: 输入验证码...');
        await agent.aiAct(`type "${captchaCode}" in the verification code input field`);
        // await sleep(1000);

        // 点击登录按钮
        console.log('步骤 6: 点击登录按钮...');
        await agent.aiAct('click on the login button');
        await sleep(3000);

        // 验证登录是否成功
        const isLoggedIn = await agent.aiBoolean(
          'Is the user successfully logged in? Check if there is a main dashboard or menu visible'
        );

        if (isLoggedIn) {
          loginSuccess = true;
          console.log('✅ 登录成功！');
        } else {
          console.log(`❌ 登录失败，验证码可能识别错误`);
          
          if (retryCount < MAX_RETRY_TIMES) {
            console.log('准备重新识别验证码...');
            // 刷新验证码图片（点击验证码图片）
            await agent.aiAct('click on the captcha image to refresh it');
            await sleep(1000);
          }
        }
      } catch (error) {
        console.error(`第 ${retryCount} 次尝试出错:`, error);
        if (retryCount < MAX_RETRY_TIMES) {
          console.log('准备重试...');
          await sleep(1000);
        }
      }
    }

    if (!loginSuccess) {
      console.log(`\n❌ 登录失败！已重试 ${MAX_RETRY_TIMES} 次`);
    }

    // 等待一段时间以便观察结果
    await sleep(5000);

    await browser.close();
  })()
);
