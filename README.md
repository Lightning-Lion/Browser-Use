# 浏览器控制

> 适合配合Qoder使用，进行网页逆向、爬虫。

### 安装步骤：

- 使用MacOS系统

- 电脑上需要有Chrome浏览器、Node运行时

- 安装依赖

```bash
npm install
```

### 使用步骤：

先创建一个新的profile

```bash
mkdir -p ~/chrome-debug-profile
```

然后启动可以被控制的浏览器（会带有独立的Cookie）
```bash
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222 \
  --user-data-dir=~/chrome-debug-profile \
  --no-first-run \
  --no-default-browser-check
```

然后进入你需要逆向的网页（需要你自己打开网页）

然后就可以让Qoder逆向该网页

比如跟Qoder说：

```plaintext
使用`chrome_remote_debug.js`工具，你帮我调查一下当前打开的网页是用什么框架开发的？ 
```

如果最后Qoder得到的结论是Next.js，说明Qoder**正确使用**了`chrome_remote_debug.js`工具。