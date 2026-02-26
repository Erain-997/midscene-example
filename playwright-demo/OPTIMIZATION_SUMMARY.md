# CMS 用户管理自动化测试优化总结

## 优化目标
将原本完全依赖 AI 的自动化测试改为"原生 Playwright + AI 后备"的混合模式，提高执行速度、降低成本、减少 AI 调用次数。

## 文件说明

### 1. cms-login-fast.ts
快速登录脚本，优化了登录流程。

**优化点：**
- 使用原生 Playwright 选择器进行用户名、密码输入
- 只在验证码识别时使用 AI（必须使用 AI 的场景）
- 添加验证码识别重试机制（最多 3 次）
- 登录成功后自动关闭弹窗

**执行命令：**
```bash
npm run test-login-fast
```

### 2. cms-user-management-fast.ts
用户管理自动化测试脚本，包含完整的登录 + 用户搜索 + 修改流程。

**优化点：**
- 复用登录逻辑（提取为 `loginToCMS` 函数）
- 所有操作优先使用原生 Playwright 选择器
- 每个操作提供多个备选选择器，提高成功率
- AI 仅作为后备方案
- 特别处理弹窗场景，避免误操作页面元素

**执行命令：**
```bash
npm run test-cms-fast
```

## 详细流程

### 登录流程（步骤 1-7）
1. 打开 CMS 登录页面
2. 点击"密码登录"
3. 输入用户名：`子游-所有角色`
4. 输入密码：`66666`
5. 检查是否需要验证码
   - 无验证码：直接登录
   - 有验证码：AI 识别验证码（最多重试 3 次）
6. 登录成功后关闭弹窗

### 用户管理流程（步骤 8-15）
8. 滚动左侧菜单至底部
9. 点击"系统管理"
10. 点击"用户管理"
11. **搜索用户**：在搜索框输入 `子游-自动化专属`
12. **点击搜索按钮**（或按 Enter 键）
13. **点击搜索结果中的修改按钮**
14. **修改用户昵称**：在弹窗中的昵称输入框追加当前时间
15. **点击弹窗中的确定按钮**

## 关键优化技术

### 1. 多选择器策略
为每个操作提供多个备选选择器，按优先级尝试：

```typescript
const searchInputSelectors = [
  'input[placeholder*="用户名"]',
  'input[placeholder*="姓名"]',
  'input[placeholder*="名称"]',
  'input[placeholder*="搜索"]',
  // ... 更多选择器
];
```

### 2. 弹窗元素定位
通过在选择器前加上弹窗容器，确保操作的是弹窗内的元素：

```typescript
// ✅ 正确：定位弹窗中的输入框
'.modal input[placeholder*="昵称"]'
'.dialog input[placeholder*="昵称"]'
'.ant-modal input[placeholder*="昵称"]'

// ❌ 错误：可能定位到页面筛选框
'input[placeholder*="昵称"]'
```

### 3. 弹窗状态验证
在操作前后验证弹窗状态：

```typescript
// 操作前：等待弹窗打开
await modal.waitFor({ state: 'visible', timeout: 3000 });

// 操作后：验证弹窗关闭（表示操作成功）
if (modalClosed) {
  console.log('✓ 弹窗已关闭，修改操作可能已成功');
}
```

### 4. 关闭弹窗函数
通用的弹窗关闭函数，支持多种关闭方式：

```typescript
async function closePopup(page: Page): Promise<void> {
  // 尝试多种关闭按钮选择器
  // 尝试按 ESC 键关闭
  // 容错处理
}
```

### 5. AI 后备方案
当所有原生选择器都失败时，使用 AI：

```typescript
if (!clicked) {
  console.log('⚠️ 未找到按钮，尝试使用 AI...');
  await agent.aiAct('click on the button');
}
```

## 性能对比

### 原版（cms-user-management.ts）
- AI 调用次数：~10 次
- 执行时间：~2-3 分钟
- 成本：较高
- 报告大小：较大（包含所有步骤的截图）

### 优化版（cms-user-management-fast.ts）
- AI 调用次数：1-2 次（仅验证码识别 + 可能的后备方案）
- 执行时间：~30-60 秒
- 成本：降低 80-90%
- 报告大小：较小（仅包含 AI 操作的截图）

## 配置项

### 可配置常量
```typescript
const MAX_RETRY_TIMES = 3;           // 验证码识别最大重试次数
const SEARCH_USERNAME = '子游-自动化专属'; // 要搜索的用户名
```

### 环境变量（.env 文件）
```
# AI 模型配置
MIDSCENE_MODEL_NAME=qwen3-vl-plus
MIDSCENE_API_KEY=your_api_key
```

## 支持的 UI 框架

代码中的选择器支持以下常见 UI 框架：
- Ant Design (`.ant-modal`, `.ant-btn-primary`)
- Element UI (`.el-dialog`, `.el-button--primary`)
- iView (`.ivu-modal`)
- 原生 HTML (`.modal`, `.dialog`)
- ARIA 标准 (`[role="dialog"]`, `[aria-label="Close"]`)

## 故障排查

### 问题：找不到搜索框
**解决方案：**
1. 检查页面是否完全加载
2. 增加等待时间 `await sleep(2000)`
3. 使用浏览器开发者工具查看实际的选择器
4. 添加新的选择器到 `searchInputSelectors` 数组

### 问题：误操作页面元素而非弹窗元素
**解决方案：**
1. 确保选择器包含弹窗容器前缀（如 `.modal`, `.dialog`）
2. 添加弹窗状态验证
3. 增加等待时间让弹窗完全加载

### 问题：验证码识别失败
**解决方案：**
1. 检查 AI 模型配置是否正确
2. 验证 API Key 是否有效
3. 查看 `midscene_run/log/ai-call.log` 日志
4. 调整 `MAX_RETRY_TIMES` 增加重试次数

## 最佳实践

1. **优先使用原生选择器**：速度快、成本低、可靠性高
2. **提供多个备选选择器**：提高兼容性和成功率
3. **AI 作为后备方案**：在原生方法失败时使用
4. **添加详细日志**：便于调试和问题定位
5. **验证操作结果**：确保每步操作成功
6. **处理弹窗场景**：使用容器选择器避免误操作
7. **配置化关键参数**：便于维护和复用

## 未来优化方向

1. 将登录逻辑提取为独立的工具函数库
2. 添加更多的错误处理和重试机制
3. 支持配置文件管理多个测试账号
4. 添加测试报告生成和结果验证
5. 集成到 CI/CD 流程中
