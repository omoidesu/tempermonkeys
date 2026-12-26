# Tampermonkey 脚本集合

先安装 [Tampermonkey](https://www.tampermonkey.net/)，再点击下表中的安装链接，确认安装后刷新对应网页。每个脚本都可以单独使用。

| 脚本 | 适用网站 | 安装 |
| --- | --- | --- |
| 网页二维码解析 | hxcy.top、百度网盘 | [安装](https://raw.githubusercontent.com/omoidesu/tempermonkeys/main/qr-image-decoder.user.js) |
| 网盘链接快捷复制 | Hentai Sharing、HentaiBanchi | [安装](https://raw.githubusercontent.com/omoidesu/tempermonkeys/main/cloud-link-copy.user.js) |
| DLsite 社团屏蔽 | DLsite 搜索和分类结果页 | [安装](https://raw.githubusercontent.com/omoidesu/tempermonkeys/main/dlsiteBlock.user.js) |

## 网盘链接快捷复制

点击网盘链接旁的「复制网盘地址」。分卷下载可点击「复制全部分卷链接」，每行一个地址。脚本使用剪贴板写入权限，自动复制失败时可在显示的文本框中按 Ctrl+C。

## DLsite 社团屏蔽

在搜索或分类结果页点击浮动齿轮，输入社团 ID 或完整名称，点击「添加」。刷新页面并切换到网格视图查看效果。默认将匹配作品的缩略图替换为随机表情图片，图片来自 `em-content.zobj.net`。黑名单保存在 Tampermonkey 中，可在设置面板逐项删除或全部清空。

## 网页二维码解析

在 hxcy.top 帖子中点击「打开链接」，即可在新标签页打开二维码指向的地址。百度网盘需要提取码时，脚本会尝试在输入框旁显示原帖的提取码图片，方便手动输入。

- 在帖子里找到「二维码」，点击旁边的「打开链接」。脚本也会尝试识别正文中的二维码图片和下载卡片。
- 作者为「忍叶忍」时，若百度网盘链接缺少 `pwd` 参数，脚本优先使用帖内的文字提取码，缺省时使用 `yezi`。
- 从 Tampermonkey 菜单选择「解析二维码图片」，粘贴图片地址即可查看二维码内容并手动复制。

### 提取码与权限

脚本使用 jsQR 在本地解析二维码，使用跨域请求读取图床图片和查询短链跳转。由于图床域名可能变化，脚本声明了 `@connect *`。

提取码图片按百度网盘分享标识临时保存，最长保留两分钟。脚本只展示图片，不做文字识别，也不自动写入剪贴板。

如果无法提前解析 326462.xyz 的短链，脚本会直接打开短链，并暂存提取码图片 20 秒。下一个百度网盘提取码页面可能显示这张图片。此时无法确认图片与分享链接是否对应，请核对面板中的帖子编号。若提示图片读取失败，请检查图床是否可访问以及 Tampermonkey 是否允许请求该域名。
