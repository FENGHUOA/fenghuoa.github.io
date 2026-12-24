---
title: "Ubantu26.04远程连接命令行显示乱码"
date: "2026-12-23 23:46"
tags: ["测试"]
draft: false
summary: ""
---

# 问题截图
<!-- 这是一张图片，ocr 内容为： -->
![](https://cdn.nlark.com/yuque/0/2026/png/43740603/1793887325635-380d2ed2-8eb4-45c9-a693-e2894163f418.png)

# 问题原因
新版ubuntu添加了很多更丰富的状态码（如记录命令执行耗时、会话ID等），第三方远程工具不兼容导致

# 解决方案
/etc/profile末尾添加以下代码后重新远程即可解决

```plain
unset PROMPT_COMMAND
```

<!-- 这是一张图片，ocr 内容为： -->
![](https://cdn.nlark.com/yuque/0/2026/png/43740603/1793887534246-3aaa8e91-cb8c-421a-a023-673ce177acb5.png)



