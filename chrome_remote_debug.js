#!/usr/bin/env node
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

let browser = null;
let page = null;

// 显示帮助信息
function showHelp() {
  console.log(`
用法: node chrome_remote_debug.js <命令> [选项]

命令:
  html                    获取页面完整 HTML 内容
  css <selector>          获取指定元素的计算后 CSS 样式
  eval <js-file|js-code>  在页面执行 JS 代码并查看输出
                          可以是 .js 文件路径或直接传入 JS 字符串
                          注意: 代码超过200字符/多行/复杂语法时，请使用临时文件
  get <selector>          获取元素信息（支持 CSS Selector、JS Path、XPath）
                          返回: element、outerHTML、styles
  disconnect              断开 Puppeteer 连接

选项:
  --port <port>           Chrome 调试端口 (默认: 9222)
  --page-index <index>    选择页面索引 (默认: 自动选择非 DevTools 页面)
  --help                  显示帮助信息

示例:
  node chrome_remote_debug.js html
  node chrome_remote_debug.js css "#app"
  node chrome_remote_debug.js eval "document.title"
  node chrome_remote_debug.js eval ./my-script.js
  node chrome_remote_debug.js get "#app"
  node chrome_remote_debug.js get "document.body.firstElementChild"
  node chrome_remote_debug.js get "//div[@class='container']"
  node chrome_remote_debug.js disconnect
`);
}

// 解析命令行参数
function parseArgs() {
  const args = process.argv.slice(2);
  const options = {
    command: null,
    selector: null,
    script: null,
    port: 9222,
    pageIndex: null
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    
    switch (arg) {
      case '--help':
      case '-h':
        showHelp();
        process.exit(0);
        break;
      case '--port':
      case '-p':
        options.port = parseInt(args[++i], 10);
        break;
      case '--page-index':
        options.pageIndex = parseInt(args[++i], 10);
        break;
      case 'html':
      case 'css':
      case 'eval':
      case 'disconnect':
      case 'get':
        options.command = arg;
        break;
      default:
        // 如果是命令后的第一个非选项参数
        if (options.command && !options.selector && !options.script && !arg.startsWith('-')) {
          if (options.command === 'css' || options.command === 'get') {
            options.selector = arg;
          } else if (options.command === 'eval') {
            options.script = arg;
          }
        }
        break;
    }
  }

  return options;
}

// 读取 JS 代码（支持文件路径或直接传入代码）
function readScript(scriptArg) {
  // 检查是否是 .js 文件路径
  if (scriptArg.endsWith('.js') && fs.existsSync(scriptArg)) {
    console.log(`📄 从文件读取 JS 代码: ${path.resolve(scriptArg)}`);
    return fs.readFileSync(scriptArg, 'utf-8');
  }
  // 否则直接返回传入的 JS 代码字符串
  return scriptArg;
}

// 检测 JS 代码是否需要使用临时文件
function checkScriptRequirements(scriptArg) {
  // 如果是文件路径，直接通过
  if (scriptArg.endsWith('.js') && fs.existsSync(scriptArg)) {
    return { valid: true };
  }

  const MAX_LENGTH = 200;

  // 检查长度限制
  if (scriptArg.length > MAX_LENGTH) {
    return {
      valid: false,
      reason: `代码长度 (${scriptArg.length}) 超过限制 (${MAX_LENGTH})`
    };
  }

  // 检查是否多行
  if (scriptArg.includes('\n')) {
    return {
      valid: false,
      reason: '代码包含多行，请使用临时文件'
    };
  }

  // 静态语法检查
  try {
    // eslint-disable-next-line no-new-func
    new Function('return (' + scriptArg + ')');
  } catch (err) {
    return {
      valid: false,
      reason: `语法错误: ${err.message}`
    };
  }

  return { valid: true };
}

// 判断选择器类型
function detectSelectorType(selector) {
  // XPath: 以 // 或 / 开头
  if (selector.startsWith('//') || selector.startsWith('/')) {
    return 'xpath';
  }
  // JS Path: 包含 document 或 window 或以 document 开头
  if (selector.includes('document') || selector.includes('window') || /^[a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)+$/.test(selector)) {
    return 'jspath';
  }
  // 默认 CSS Selector
  return 'css';
}

// 连接到 Chrome
async function connectToChrome(port, pageIndex) {
  const browserURL = `http://localhost:${port}`;
  console.log(`🔌 正在连接到 Chrome (${browserURL})...`);
  
  browser = await puppeteer.connect({
    browserURL: browserURL,
    defaultViewport: null
  });
  
  const pages = await browser.pages();
  console.log(`📄 找到 ${pages.length} 个页面:`);
  pages.forEach((p, i) => {
    console.log(`  [${i}] ${p.url()}`);
  });
  
  // 选择页面
  if (pageIndex !== null && pageIndex >= 0 && pageIndex < pages.length) {
    page = pages[pageIndex];
  } else {
    // 自动选择第一个非 DevTools 页面
    page = pages.find(p => !p.url().startsWith('devtools://')) || pages[0];
  }
  
  const title = await page.title().catch(() => '无标题');
  console.log(`\n🔗 已连接到: ${title}`);
  console.log(`   URL: ${page.url()}`);
  
  return page;
}

// 能力 1: 获取 HTML 内容
async function getFullHTML() {
  const html = await page.content();
  return html;
}

// 能力 2: 获取元素计算后的 CSS
async function getComputedCSS(selector) {
  const result = await page.evaluate((sel) => {
    const element = document.querySelector(sel);
    if (!element) {
      return { success: false, error: `未找到元素: ${sel}` };
    }
    
    const computedStyle = window.getComputedStyle(element);
    const styles = {};
    
    // 获取常用 CSS 属性
    const commonProps = [
      'display', 'position', 'width', 'height', 'top', 'left', 'right', 'bottom',
      'margin', 'padding', 'border', 'background', 'color', 'font-size',
      'font-family', 'font-weight', 'line-height', 'text-align', 'visibility',
      'opacity', 'z-index', 'overflow', 'transform', 'transition'
    ];
    
    for (const prop of commonProps) {
      const value = computedStyle.getPropertyValue(prop);
      if (value && value !== 'initial' && value !== 'none') {
        styles[prop] = value;
      }
    }
    
    // 获取元素位置和尺寸
    const rect = element.getBoundingClientRect();
    
    return {
      success: true,
      tagName: element.tagName,
      className: element.className,
      id: element.id,
      rect: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        top: rect.top,
        left: rect.left
      },
      styles: styles
    };
  }, selector);
  
  return result;
}

// 能力 3: 执行 JS 代码
async function executeJS(script) {
  // 设置控制台监听
  const consoleMessages = [];
  const consoleHandler = (msg) => {
    const type = msg.type().toUpperCase();
    const text = msg.text();
    consoleMessages.push({ type, text });
    console.log(`📟 [${type}] ${text}`);
  };
  page.on('console', consoleHandler);
  
  // 在页面上下文中执行代码
  const evalResult = await page.evaluate((code) => {
    try {
      // eslint-disable-next-line no-new-func
      const fn = new Function('return (' + code + ')');
      const result = fn();
      const resultType = typeof result;
      
      // 尝试序列化结果
      let serialized = null;
      let stringResult = String(result);
      try {
        serialized = JSON.stringify(result);
      } catch (e) {
        // 无法序列化，使用字符串表示
      }
      
      return {
        success: true,
        resultType: resultType,
        serialized: serialized,
        stringResult: stringResult
      };
    } catch (err) {
      return {
        success: false,
        error: err.message,
        stack: err.stack
      };
    }
  }, script);
  
  // 等待可能的异步控制台输出
  await new Promise(r => setTimeout(r, 100));
  
  page.off('console', consoleHandler);
  
  return {
    ...evalResult,
    consoleOutput: consoleMessages
  };
}

// 能力 4: 获取元素信息（支持 CSS Selector、JS Path、XPath）
async function getElementInfo(selector) {
  const selectorType = detectSelectorType(selector);
  console.log(`🔍 检测选择器类型: ${selectorType}`);

  const result = await page.evaluate((sel, type) => {
    let element = null;

    try {
      if (type === 'xpath') {
        // XPath
        const result = document.evaluate(sel, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
        element = result.singleNodeValue;
      } else if (type === 'jspath') {
        // JS Path
        // eslint-disable-next-line no-new-func
        const fn = new Function('return ' + sel);
        element = fn();
      } else {
        // CSS Selector
        element = document.querySelector(sel);
      }

      if (!element) {
        return { success: false, error: `未找到元素: ${sel}` };
      }

      // 获取计算样式
      const computedStyle = window.getComputedStyle(element);
      const styles = {};

      // 获取常用 CSS 属性
      const commonProps = [
        'display', 'position', 'width', 'height', 'top', 'left', 'right', 'bottom',
        'margin', 'padding', 'border', 'background', 'color', 'font-size',
        'font-family', 'font-weight', 'line-height', 'text-align', 'visibility',
        'opacity', 'z-index', 'overflow', 'transform', 'transition'
      ];

      for (const prop of commonProps) {
        const value = computedStyle.getPropertyValue(prop);
        if (value && value !== 'initial' && value !== 'none') {
          styles[prop] = value;
        }
      }

      // 获取元素位置和尺寸
      const rect = element.getBoundingClientRect();

      return {
        success: true,
        selectorType: type,
        selector: sel,
        element: {
          tagName: element.tagName,
          className: element.className,
          id: element.id,
          name: element.name || null,
          type: element.type || null,
          href: element.href || null,
          src: element.src || null,
          textContent: element.textContent ? element.textContent.substring(0, 200) : null,
          innerText: element.innerText ? element.innerText.substring(0, 200) : null
        },
        outerHTML: element.outerHTML,
        rect: {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          top: rect.top,
          left: rect.left,
          right: rect.right,
          bottom: rect.bottom
        },
        styles: styles
      };
    } catch (err) {
      return { success: false, error: err.message, selectorType: type };
    }
  }, selector, selectorType);

  return result;
}

// 能力 5: 断开连接
async function disconnect() {
  if (browser) {
    await browser.disconnect();
    console.log('✅ 已断开 Puppeteer 连接');
    browser = null;
    page = null;
  } else {
    console.log('⚠️ 当前没有活跃的连接');
  }
}



// 主函数
async function main() {
  const options = parseArgs();
  
  if (!options.command) {
    console.error('❌ 错误: 请指定命令');
    showHelp();
    process.exit(1);
  }
  
  // 处理 disconnect 命令（不需要连接）
  if (options.command === 'disconnect') {
    await disconnect();
    return;
  }
  
  try {
    // 连接到 Chrome
    await connectToChrome(options.port, options.pageIndex);
    
    let result = null;
    
    switch (options.command) {
      case 'html':
        console.log('\n📄 获取 HTML 内容...');
        const html = await getFullHTML();
        console.log(`\nHTML 总长度: ${html.length} 字符`);
        console.log('\n--- HTML 前 500 字符 ---');
        console.log(html.substring(0, 500));
        console.log('...');
        result = { length: html.length, preview: html.substring(0, 500) };
        break;
        
      case 'css':
        if (!options.selector) {
          console.error('❌ 错误: 请提供 CSS 选择器，例如: node chrome_remote_debug.js css "#app"');
          process.exit(1);
        }
        console.log(`\n🎨 获取元素 "${options.selector}" 的计算样式...`);
        const cssResult = await getComputedCSS(options.selector);
        if (cssResult.success) {
          console.log(`\n元素: <${cssResult.tagName}>${cssResult.id ? '#' + cssResult.id : ''}${cssResult.className ? '.' + cssResult.className.split(' ').join('.') : ''}`);
          console.log(`位置: x=${cssResult.rect.x.toFixed(2)}, y=${cssResult.rect.y.toFixed(2)}`);
          console.log(`尺寸: ${cssResult.rect.width.toFixed(2)} x ${cssResult.rect.height.toFixed(2)}`);
          console.log('\n--- CSS 样式 ---');
          console.log(JSON.stringify(cssResult.styles, null, 2));
        } else {
          console.error(`❌ ${cssResult.error}`);
          process.exit(1);
        }
        result = cssResult;
        break;
        
      case 'eval':
        if (!options.script) {
          console.error('❌ 错误: 请提供要执行的 JS 代码或 .js 文件路径，例如: node chrome_remote_debug.js eval "document.title"');
          process.exit(1);
        }

        // 检测是否需要使用临时文件
        const checkResult = checkScriptRequirements(options.script);
        if (!checkResult.valid) {
          console.error(`❌ 错误: ${checkResult.reason}`);
          console.error('💡 提示: 请将代码写入临时文件，然后使用文件路径执行');
          console.error('   示例: echo "你的代码" > /tmp/script.js && node chrome_remote_debug.js eval /tmp/script.js');
          process.exit(1);
        }

        // 读取脚本（支持文件或直接传入代码）
        const scriptCode = readScript(options.script);
        console.log(`\n⚡ 执行 JS 代码...`);
        const evalResult = await executeJS(scriptCode);
        console.log('\n--- 执行结果 ---');
        if (evalResult.success) {
          console.log('✅ 执行成功');
          console.log(`返回类型: ${evalResult.resultType}`);
          if (evalResult.serialized !== null && evalResult.serialized !== undefined) {
            console.log('返回值:', JSON.parse(evalResult.serialized));
          } else {
            console.log('返回值:', evalResult.stringResult);
          }
        } else {
          console.log('❌ 执行失败:', evalResult.error);
          if (evalResult.stack) console.log('堆栈:', evalResult.stack);
        }
        if (evalResult.consoleOutput.length > 0) {
          console.log('\n控制台输出:');
          evalResult.consoleOutput.forEach(msg => console.log(`  [${msg.type}] ${msg.text}`));
        }
        result = evalResult;
        break;

      case 'get':
        if (!options.selector) {
          console.error('❌ 错误: 请提供选择器，例如: node chrome_remote_debug.js get "#app"');
          console.error('   支持 CSS Selector、JS Path、XPath');
          process.exit(1);
        }
        console.log(`\n🔍 获取元素信息: "${options.selector}"`);
        const elementResult = await getElementInfo(options.selector);
        if (elementResult.success) {
          console.log(`\n✅ 找到元素 (${elementResult.selectorType})`);
          console.log(`\n--- 元素信息 ---`);
          console.log(`标签: <${elementResult.element.tagName}>${elementResult.element.id ? '#' + elementResult.element.id : ''}${elementResult.element.className ? '.' + elementResult.element.className.split(' ').join('.') : ''}`);
          if (elementResult.element.name) console.log(`name: ${elementResult.element.name}`);
          if (elementResult.element.type) console.log(`type: ${elementResult.element.type}`);
          if (elementResult.element.href) console.log(`href: ${elementResult.element.href}`);
          if (elementResult.element.src) console.log(`src: ${elementResult.element.src}`);
          if (elementResult.element.textContent) console.log(`textContent: ${elementResult.element.textContent.substring(0, 100)}${elementResult.element.textContent.length > 100 ? '...' : ''}`);

          console.log(`\n--- 位置和尺寸 ---`);
          console.log(`位置: x=${elementResult.rect.x.toFixed(2)}, y=${elementResult.rect.y.toFixed(2)}`);
          console.log(`尺寸: ${elementResult.rect.width.toFixed(2)} x ${elementResult.rect.height.toFixed(2)}`);

          console.log(`\n--- Outer HTML ---`);
          console.log(elementResult.outerHTML.substring(0, 500));
          if (elementResult.outerHTML.length > 500) console.log('...');

          console.log(`\n--- CSS 样式 ---`);
          console.log(JSON.stringify(elementResult.styles, null, 2));
        } else {
          console.error(`❌ ${elementResult.error}`);
          process.exit(1);
        }
        result = elementResult;
        break;
        
      default:
        console.error(`❌ 未知命令: ${options.command}`);
        showHelp();
        process.exit(1);
    }
    
    // 非交互模式下断开连接
    if (options.command !== 'interactive') {
      await disconnect();
    }
    
  } catch (err) {
    console.error('❌ 错误:', err.message);
    process.exit(1);
  }
}

// 导出函数供其他模块使用
module.exports = { getFullHTML, getComputedCSS, executeJS, getElementInfo, disconnect, connectToChrome };

// 运行主函数
main();
