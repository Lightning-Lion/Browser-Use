# 浏览器控制

先创建一个新的profile

```bash
mkdir -p ~/chrome-debug-profile
```

然后直接打开浏览器
```bash
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222 \
  --user-data-dir=~/chrome-debug-profile \
  --no-first-run \
  --no-default-browser-check
```