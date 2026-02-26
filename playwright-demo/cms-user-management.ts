import { chromium } from 'playwright';
import { PlaywrightAgent } from '@midscene/web/playwright';
import 'dotenv/config'; // read environment variables from .env file

const sleep = (ms: number | undefined) => new Promise((r) => setTimeout(r, ms));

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

    // 1. 打开地址
    console.log('步骤 1: 打开 CMS 系统...');
    await page.goto('https://cms-test.ffff.team/');
    await sleep(3000);

    // 初始化 Midscene agent
    const agent = new PlaywrightAgent(page);

    // 2. 在左侧黑色菜单栏中下滑至最底部
    console.log('步骤 2: 滚动菜单至底部...');
    await agent.aiAct('scroll down to the bottom in the left black menu bar');
    await sleep(1000);

    // 3. 找到系统管理，点击打开下拉框
    console.log('步骤 3: 点击系统管理...');
    await agent.aiAct('click on "系统管理" to open the dropdown');
    await sleep(1000);

    // 4. 点击用户管理
    console.log('步骤 4: 点击用户管理...');
    await agent.aiAct('click on "用户管理"');
    await sleep(2000);

    // 等待列表数据加载
    await agent.aiWaitFor('there is a list with user data on the page');
    console.log('用户列表已加载');

    // 5. 点击最后一页
    console.log('步骤 5: 跳转到最后一页...');
    await agent.aiAct('click on the last page button in pagination');
    await sleep(2000);

    // 点击最后一条数据中的修改操作
    console.log('步骤 6: 点击最后一条数据的修改按钮...');
    await agent.aiAct('click on the edit/modify button of the last row in the table');
    await sleep(2000);

    // 6. 修改用户昵称，在最后追加当前时间
    console.log('步骤 7: 修改用户昵称...');
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const timeString = `${hours}点${minutes}分`;
    
    console.log(`追加时间: ${timeString}`);
    await agent.aiAct(`append "${timeString}" to the end of the user nickname field`);
    await sleep(1000);

    // 7. 点击确定
    console.log('步骤 8: 点击确定按钮...');
    await agent.aiAct('click on the confirm/OK button');
    await sleep(2000);

    console.log('✅ 所有步骤完成！');

    // 可选：等待一段时间以便观察结果
    await sleep(3000);

    await browser.close();
  })()
);
