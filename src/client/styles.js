/**
 * 插件注入到宿主页面的一份 CSS。
 *
 * 设置页/菜单等界面主题色、背景与边框走 DSH 外壳提供的 --dsw-alias-* 变量；
 * 桌宠气泡为了贴近角色本身，使用 --wp-bubble-* 自定义属性维护一套鲸鱼天空蓝配色
 * （默认亮色，body[data-ds-dark-theme] 下切换为深色版本），不依赖宿主的品牌色。
 * 类名统一 wp- 前缀，避免与宿主/其它插件冲突。改样式只改这里，index.js 不再承载 CSS。
 */
export const PLUGIN_CSS = [
    // 根容器：fixed 固定定位、层级 40（界面之上）、整体点击穿透、禁止选中
    '.wp-root{position:fixed;z-index:40;pointer-events:none;user-select:none}',
    // 默认角落：右下 / 左下
    '.wp-root[data-corner="bottom-right"]{right:24px;bottom:0}',
    '.wp-root[data-corner="bottom-left"]{left:24px;bottom:0}',
    '.wp-root[data-corner=top-right]{right:24px;top:0}',
    '.wp-root[data-corner=top-left]{left:24px;top:0}',
    // 舞台：16:9（--wp-size 为宽度，默认 462px ≈ 高 260px），本身不响应鼠标
    '.wp-stage{position:relative;width:var(--wp-size,462px);height:calc(var(--wp-size,462px)*9/16);pointer-events:none}',
    // 视频：铺满舞台、保持比例，pointer-events:none 完全穿透——
    // 交互统一由覆盖 HIT_BOX 区域的 .wp-hit 层负责，透明区域点击直达下层 UI
    '.wp-video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;opacity:0;transition:opacity .18s ease;transform-origin:center}',
    // 显示中的视频（is-front 类）
    '.wp-video.is-front{opacity:1}',
    // 首帧海报层：视频就绪前先用静态 PNG 占位（带 alpha），避免冷启动空白
    '.wp-poster{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;transition:opacity .24s ease}',
    '.wp-poster.is-hidden{opacity:0}',
    '@media (prefers-reduced-motion: reduce){.wp-poster{transition:none}}',
    // 命中层：覆盖人物区域（HIT_BOX），唯一可交互区域；光标跟随 + 拖拽抓取
    '.wp-hit{position:absolute;pointer-events:auto;cursor:default;z-index:1}',
    '.wp-hit.dragging{cursor:grabbing}',
    // 选中态（左键单击宠物进入"目标移动"模式）：命中层画虚线高亮圈
    '.wp-root.wp-selected .wp-hit{outline:2px dashed var(--dsw-alias-brand-primary);outline-offset:3px;border-radius:8px}',
    // 无障碍：用户系统开启"减少动态效果"时关闭过渡动画
    '@media (prefers-reduced-motion: reduce){.wp-video{transition:none}}',
    // ===== 交互动效 =====
    // wp-fx：JS 指令式 transform 层（光标倾斜跟随 / 拖拽挤压拉伸）；
    // wp-breathe：CSS 动画层（点击弹跳 / 放置回落）。
    // 分两层避免 JS inline transform 与 CSS animation 相互覆盖；
    // 命中层在 fx 之外，交互几何不受形变影响。变换原点取脚底（y=330/360）
    '.wp-fx{position:absolute;inset:0;pointer-events:none;transform-origin:50% 91.7%;will-change:transform}',
    '.wp-breathe{position:absolute;inset:0;transform-origin:50% 91.7%}',
    // 点击弹跳：先纵向压扁再回弹（squash & stretch）。
    // 幅度走 --pop-amp 变量：弹跳未结束时再次点击只加大变量（动画连续，
    // 不重启 → 无跳变），播完 onAnimationEnd 摘 class 恢复默认幅度
    '.wp-breathe.wp-pop{--pop-amp:.06;animation:wpPop .42s cubic-bezier(.34,1.56,.64,1)}',
    '@keyframes wpPop{0%{transform:scale(1)}30%{transform:scale(calc(1 + var(--pop-amp)),calc(1 - var(--pop-amp)*1.17))}62%{transform:scale(calc(1 - var(--pop-amp)*.5),calc(1 + var(--pop-amp)*.5))}100%{transform:scale(1)}}',
    // 撞墙反弹：横向压扁再回弹（与 wp-pop 同节奏，方向转 90°）
    '.wp-breathe.wp-squash-x{animation:wpSquashX .42s cubic-bezier(.34,1.56,.64,1)}',
    '@keyframes wpSquashX{0%{transform:scale(1)}30%{transform:scale(.93,1.06)}62%{transform:scale(1.03,.97)}100%{transform:scale(1)}}',
    // 拖拽松手/惯性结束的落定回弹
    '.wp-breathe.wp-settle{animation:wpSettle .5s cubic-bezier(.34,1.56,.64,1)}',
    '@keyframes wpSettle{0%{transform:scale(1.09,.9)}45%{transform:scale(.96,1.04)}100%{transform:scale(1)}}',
    '@media (prefers-reduced-motion: reduce){.wp-breathe.wp-pop,.wp-breathe.wp-squash-x,.wp-breathe.wp-settle{animation:none}}',
    // ===== 设置卡片（wp-sf-*）—— 复刻官方插件卡片视觉（同款 --dsw-alias-* token） =====
    // 卡片容器：边框/圆角/背景 + 展开态（对齐官方 PluginCard）
    '.wp-sf-card{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);border-radius:12px;list-style:none;transition:border-color .16s,background .16s}',
    '.wp-sf-card:hover{border-color:var(--dsw-alias-label-dimmed)}',
    '.wp-sf-cardOpen{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-label-dimmed)}',
    // 折叠头部：标题 + 描述 + 状态徽章 + 箭头
    '.wp-sf-header{appearance:none;width:100%;font:inherit;color:inherit;text-align:left;cursor:pointer;background:0 0;border:0;border-radius:12px;align-items:center;gap:12px;padding:14px 16px;display:flex}',
    '.wp-sf-header:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}',
    '.wp-sf-headText{flex-direction:column;flex:1;gap:4px;min-width:0;display:flex}',
    '.wp-sf-name{color:var(--dsw-alias-label-primary);font-size:15px;font-weight:600;line-height:1.4}',
    '.wp-sf-desc{color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:1.5}',
    '.wp-sf-chevron{color:var(--dsw-alias-label-tertiary);flex:none;transition:transform .16s;display:block}',
    '.wp-sf-chevronOpen{transform:rotate(180deg)}',
    '.wp-sf-badge{white-space:nowrap;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary);border-radius:999px;flex:none;padding:1px 8px;font-size:11px;font-weight:500;line-height:17px}',
    '.wp-sf-badgeOk{white-space:nowrap;color:var(--dsw-alias-label-tertiary);border-radius:999px;flex:none;padding:1px 8px;font-size:11px;line-height:17px}',
    // 展开体：分区标题 + 字段行 + 底部操作
    '.wp-sf-body{border-top:1px solid var(--dsw-alias-border-l2);padding:16px;display:flex;flex-direction:column}',
    '.wp-sf-section{margin:12px 0 0;padding:13px 0 9px;border-top:1px solid var(--dsw-alias-border-l2);font-size:13px;font-weight:600;line-height:1.5;color:var(--dsw-alias-label-primary)}',
    // 字段行（紧凑：label 左 + 控件右，同行）；提示信息常显在 label 下方
    '.wp-sf-field{flex-direction:row;align-items:flex-start;gap:12px;padding:10px 0;display:flex}',
    '.wp-sf-fieldIntent{align-items:center}.wp-sf-fieldIntent .wp-sf-label{padding-top:0}',
    '.wp-sf-field+.wp-sf-field{border-top:1px solid var(--dsw-alias-border-l2)}',
    '.wp-sf-label{min-width:0;color:var(--dsw-alias-label-primary);flex:0 0 120px;font-size:13px;font-weight:500;line-height:1.5;padding-top:3px}',
    '.wp-sf-fieldHint{display:block;margin-top:2px;color:var(--dsw-alias-label-tertiary);font-size:11px;font-weight:400;line-height:1.45}',
    '.wp-sf-control{flex:1;min-width:0}',
    // 参数组合行：一行多个 label+控件 小组
    '.wp-sf-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px 20px;padding:10px 0}',
    '.wp-sf-row+.wp-sf-row{border-top:1px solid var(--dsw-alias-border-l2)}',
    '.wp-sf-inline{display:flex;align-items:center;justify-content:flex-start;gap:8px;min-width:0;font-size:13px;color:var(--dsw-alias-label-primary);white-space:nowrap}',
    '.wp-sf-input{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);font:inherit;color:var(--dsw-alias-label-primary);border-radius:8px;padding:0 12px;font-size:13px;line-height:1.5}',
    '.wp-sf-input:focus-visible{border-color:var(--dsw-alias-brand-primary);outline:none}',
    '.wp-sf-input[type=number]{height:34px;width:96px}',
    '.wp-sf-inline .wp-sf-input[type=number]{width:76px}',
    '.wp-sf-input[multiple]{height:auto;min-height:56px;padding:6px 8px}',
    '.wp-sf-select{border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3);font:inherit;color:var(--dsw-alias-label-primary);border-radius:8px;height:34px;padding:0 8px;font-size:13px}',
    '.wp-sf-select:focus-visible{border-color:var(--dsw-alias-brand-primary);outline:none}',
    '.wp-sf-footer{border-top:1px solid var(--dsw-alias-border-l2);justify-content:flex-end;align-items:center;gap:8px;margin-top:12px;padding:12px 0 0;display:flex}',
    '.wp-sf-error{min-width:0;color:var(--dsw-alias-label-error);flex:1;margin:0;font-size:12px;line-height:1.5}',
    // 动作选择器：chips 标签 + 搜索浮层（替代 <select multiple> 的空白行与超长高度）
    '.wp-sf-pickerWrap{position:relative}',
    '.wp-sf-icon{display:block}',
    '.wp-sf-chips{flex-wrap:wrap;gap:6px;display:flex;align-items:center}',
    '.wp-sf-chip{white-space:nowrap;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);border-radius:999px;padding:2px 8px 2px 10px;font-size:12px;line-height:18px;display:inline-flex;align-items:center;gap:6px}',
    '.wp-sf-chipX{appearance:none;border:0;background:0 0;cursor:pointer;color:var(--dsw-alias-label-tertiary);padding:2px;display:inline-flex;align-items:center;justify-content:center}',
    '.wp-sf-chipX:hover{color:var(--dsw-alias-label-error)}',
    '.wp-sf-add{appearance:none;font:inherit;cursor:pointer;border:1px dashed var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);background:0 0;border-radius:999px;padding:2px 12px;font-size:12px;line-height:18px;display:inline-flex;align-items:center;gap:4px}',
    '.wp-sf-add:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-dimmed)}',
    '.wp-sf-picker{position:absolute;left:0;top:calc(100% + 4px);z-index:60;width:100%;max-width:340px;box-sizing:border-box;background:var(--dsw-alias-bg-layer-3);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:8px}',
    '.wp-sf-picker{transform-origin:top left;animation:wpDropdownIn .16s ease-out}',
    '@keyframes wpDropdownIn{from{opacity:0;transform:translateY(-4px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}',
    '.wp-sf-pickerSearch{width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);border-radius:8px;padding:6px 10px;font-size:13px;margin-bottom:6px}',
    '.wp-sf-pickerSearch:focus-visible{border-color:var(--dsw-alias-brand-primary);outline:none}',
    // 分类 tab：小号 pill 按钮，active 高亮
    '.wp-sf-cats{flex-wrap:wrap;gap:4px;margin-bottom:6px;display:flex}',
    '.wp-sf-cat{appearance:none;font:inherit;cursor:pointer;border:1px solid var(--dsw-alias-border-l2);background:0 0;color:var(--dsw-alias-label-secondary);border-radius:999px;padding:2px 10px;font-size:12px;line-height:18px}',
    '.wp-sf-cat:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-dimmed)}',
    '.wp-sf-catOn{background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-dimmed)}',
    '.wp-sf-checkbox{width:16px;height:16px;accent-color:var(--dsw-alias-brand-primary);cursor:pointer;margin:0}',
    // ===== 气泡与文字：软萌鲸鱼泡泡风 =====
    // 气泡字体：站酷快乐体（SIL OFL 1.1，assets/thumb/fonts/ 随包分发，离线可用）。
    // 覆盖常用简体中文与基本拉丁字母；缺字（日文假名、西里尔字母、带重音拉丁字母）按下方字体栈回退到系统字体。
    '@font-face{font-family:"ZCOOL KuaiLe";font-style:normal;font-weight:400;font-display:swap;src:url("/whale-pet/fonts/ZCOOLKuaiLe-Regular.woff2") format("woff2")}',
    // 气泡配色：取自桌宠本身（蓝发、白色蕾丝、天空蓝高光），整体调浅为奶油天空蓝；
    // 亮色为默认值，宿主开启深色主题（body[data-ds-dark-theme]）时切换到对应的夜空蓝版本。
    '.wp-bubble{--wp-bubble-top:#fbfdff;--wp-bubble-bottom:#dcecff;--wp-bubble-rim:#9cc5f4;--wp-bubble-puff-top:#ddeeff;--wp-bubble-puff-bottom:#bfdfff;--wp-bubble-ink:#22355e;--wp-bubble-ink-soft:#465a82;--wp-bubble-soft:rgba(126,174,235,.18);--wp-bubble-line:#c3dbfb;--wp-bubble-shadow:rgba(45,92,170,.2);--wp-bubble-gloss:#ffffff;--wp-bubble-spark:#ffd166;--wp-bubble-spark-shadow:rgba(196,132,20,.35);--wp-bubble-bar-a:#8cc0ff;--wp-bubble-bar-b:#ffaec9}',
    'body[data-ds-dark-theme] .wp-bubble{--wp-bubble-top:#455a8d;--wp-bubble-bottom:#2a385d;--wp-bubble-rim:#8fb0ee;--wp-bubble-puff-top:#4a6096;--wp-bubble-puff-bottom:#33466f;--wp-bubble-ink:#f3f7ff;--wp-bubble-ink-soft:#c7d5ef;--wp-bubble-soft:rgba(143,178,240,.22);--wp-bubble-line:#536ea4;--wp-bubble-shadow:rgba(0,0,0,.5);--wp-bubble-gloss:rgba(255,255,255,.4);--wp-bubble-spark:#ffd97a;--wp-bubble-spark-shadow:rgba(0,0,0,.4);--wp-bubble-bar-a:#86beff;--wp-bubble-bar-b:#ffa8c6}',
    // 云朵气泡：圆润的奶油云朵轮廓（SVG 见 pet-bubbles.js）+ 天蓝描边 + 顶部高光 + 小星星。
    // 入场是渐进冒出：先弹出一号小云朵，再弹出二号小云朵，然后大云朵带着文字回弹定格，
    // 最后亮起小星星；结尾整体轻飘淡出。容器本身只负责定位与结尾淡出。
    '.wp-bubble{position:absolute;left:50%;bottom:86%;transform:translateX(-50%);transform-origin:57% 100%;z-index:41;box-sizing:border-box;min-width:100px;max-width:304px;min-height:48px;color:var(--wp-bubble-ink);padding:14px 27px;font-family:"ZCOOL KuaiLe","Hiragino Maru Gothic ProN","Yuanti SC","YouYuan","Yu Gothic UI","PingFang SC","Microsoft YaHei UI",var(--dsw-font-family,sans-serif);font-size:15px;font-weight:400;line-height:1.4;letter-spacing:.02em;text-align:center;pointer-events:none;isolation:isolate;animation:wpBubbleFade 3.6s linear forwards}',
    '.wp-bubbleCloud{position:absolute;left:-22px;top:-16px;width:calc(100% + 44px);height:calc(100% + 28px);z-index:-1;overflow:visible;filter:drop-shadow(0 6px 9px var(--wp-bubble-shadow));transform-origin:57% 100%;animation:wpCloudIn .6s cubic-bezier(.34,1.56,.64,1) .58s both}',
    '.wp-bubbleText{position:relative;z-index:1;display:inline-block;word-break:keep-all;overflow-wrap:anywhere;text-wrap:balance;animation:wpTextIn .46s ease .74s both}',
    // 小云朵尾巴：两朵无描边的小云朵（填充与大云朵同款渐变）藏在大云朵后面，依次弹出
    '.wp-bubblePuffs{position:absolute;left:57%;bottom:-25px;width:46px;height:34px;margin-left:-30px;z-index:-1;overflow:visible;filter:drop-shadow(0 3px 4px var(--wp-bubble-shadow));pointer-events:none}',
    '.wp-bubblePuff{transform-box:fill-box;transform-origin:50% 50%}',
    '.wp-bubblePuff1{animation:wpPuffIn .34s cubic-bezier(.34,1.56,.64,1) .04s both}',
    '.wp-bubblePuff2{animation:wpPuffIn .36s cubic-bezier(.34,1.56,.64,1) .3s both}',
    // 右上角小星星：四角星用 clip-path 画，不占布局、不拦点击；在大云朵出现后亮起
    '.wp-bubble::before{content:"";position:absolute;z-index:2;top:-6px;right:2px;width:15px;height:15px;background:var(--wp-bubble-spark);clip-path:polygon(50% 0,59% 39%,100% 50%,59% 61%,50% 100%,41% 61%,0 50%,41% 39%);filter:drop-shadow(0 1px 1px var(--wp-bubble-spark-shadow));pointer-events:none;transform-origin:50% 50%;animation:wpStarIn .42s cubic-bezier(.34,1.56,.64,1) 1.02s both}',
    '.wp-root[data-corner=top-right] .wp-bubble,.wp-root[data-corner=top-left] .wp-bubble{top:92%;bottom:auto;transform-origin:57% 0}',
    '.wp-root[data-corner=top-right] .wp-bubbleCloud,.wp-root[data-corner=top-left] .wp-bubbleCloud{transform-origin:57% 0}',
    '.wp-root[data-corner=top-right] .wp-bubblePuffs,.wp-root[data-corner=top-left] .wp-bubblePuffs{top:-25px;bottom:auto;transform:scaleY(-1)}',
    // 常驻气泡（额度）：不播放淡出与入场动画，云朵尾巴与文字始终可见
    '.wp-bubble-sticky{animation:none}',
    '.wp-bubble-sticky::before,.wp-bubble-sticky .wp-bubbleCloud,.wp-bubble-sticky .wp-bubbleText,.wp-bubble-sticky .wp-bubblePuff{animation:none}',
    // 可点击气泡（完成/待确认提示，点一下回到对应会话）：唯一可交互的气泡
    '.wp-bubble-action{pointer-events:auto;cursor:pointer}',
    // 通知气泡：停留 8 秒，悬停暂停（方便点中）
    '.wp-bubble-notify{animation-duration:8s}',
    '.wp-bubble-notify:hover{animation-play-state:paused}',
    '.wp-bubble-action:hover{filter:brightness(1.03) saturate(1.06)}',
    // 余额气泡：与云朵同色系的奶油胶囊卡片，悬停展开详情；同样带小云朵尾巴指向桌宠
    '.wp-bubble-balance{pointer-events:auto;cursor:default;max-width:330px;min-width:176px;min-height:44px;padding:11px 22px;font-size:13.5px;background:linear-gradient(180deg,var(--wp-bubble-top),var(--wp-bubble-bottom));border:2px solid var(--wp-bubble-rim);border-radius:22px;box-shadow:0 8px 18px var(--wp-bubble-shadow),inset 0 2px 0 var(--wp-bubble-gloss)}',
    '.wp-bubble-balance .wp-bubblePuffs{bottom:-28px}',
    '.wp-root[data-corner=top-right] .wp-bubble-balance .wp-bubblePuffs,.wp-root[data-corner=top-left] .wp-bubble-balance .wp-bubblePuffs{top:-28px;bottom:auto}',
    '.wp-bubble-balance::before{top:-9px;right:14px;width:14px;height:14px}',
    '.wp-bubble-balance:hover{filter:brightness(1.02)}',
    '.wp-bubble-balance.is-open{min-width:268px;max-width:344px;padding:13px 16px 14px}',
    '.wp-bubble-balance .wp-bubbleText{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.wp-balancePanel{margin-top:9px;padding-top:9px;border-top:1.5px dashed var(--wp-bubble-line);text-align:left;cursor:default}',
    '.wp-balancePanelHead{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:12px;color:var(--wp-bubble-ink-soft)}',
    '.wp-balancePanelHead strong{color:var(--wp-bubble-ink);font-weight:600}',
    '.wp-balanceRow{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:6px;font-size:14px}',
    '.wp-balanceCurrency{color:var(--wp-bubble-ink-soft);font-size:11px;line-height:1.5;padding:0 7px;border-radius:999px;background:var(--wp-bubble-soft)}',
    '.wp-balanceAmount{font-variant-numeric:tabular-nums;font-weight:600;letter-spacing:.01em}',
    '.wp-balanceSep{color:var(--wp-bubble-ink-soft)}',
    '.wp-balanceDetail{margin:6px 0 0;font-size:12px;line-height:1.5;color:var(--wp-bubble-ink-soft);white-space:normal}',
    '.wp-balanceUpdated{font-variant-numeric:tabular-nums}',
    '.wp-balanceQuota{margin-top:9px;padding-top:9px;border-top:1.5px dashed var(--wp-bubble-line)}',
    '.wp-balanceQuotaRow{display:grid;grid-template-columns:28px 1fr 36px 42px;align-items:center;gap:7px;margin-top:6px;font-size:11.5px;color:var(--wp-bubble-ink-soft)}',
    '.wp-balanceQuotaLabel{font-variant-numeric:tabular-nums}',
    '.wp-balanceQuotaBar{height:7px;background:var(--wp-bubble-soft);border-radius:999px;overflow:hidden}',
    '.wp-balanceQuotaFill{display:block;height:100%;background:linear-gradient(90deg,var(--wp-bubble-bar-a),var(--wp-bubble-bar-b));border-radius:999px;box-shadow:inset 0 1px 0 rgba(255,255,255,.45)}',
    '.wp-balanceQuotaPct{text-align:right;color:var(--wp-bubble-ink);font-variant-numeric:tabular-nums}',
    '.wp-balanceQuotaReset{text-align:right;color:var(--wp-bubble-ink-soft);font-variant-numeric:tabular-nums}',
    '.wp-bubble-action:focus-visible{outline:none;filter:brightness(.96)}',
    // ===== 右键菜单：fixed 定位浮层，独立于舞台可点击 =====
    '.wp-menu{position:fixed;z-index:45;pointer-events:auto;min-width:150px;background:var(--dsw-alias-bg-layer-3);border:1px solid var(--dsw-alias-border-l2);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:4px;display:flex;flex-direction:column}',
    '.wp-menuItem{appearance:none;font:inherit;cursor:pointer;text-align:left;background:0 0;border:0;border-radius:7px;padding:7px 12px;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary)}',
    '.wp-menuItem:hover{background:var(--dsw-alias-bg-module-platform)}',
    '.wp-menuItem:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}',
    // ===== 自定义动作区：目录路径 + 刷新按钮 + 规格/计数提示 =====
    '.wp-sf-customDir{display:flex;align-items:center;gap:8px;min-width:0}',
    '.wp-sf-customPath{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}',
    '.wp-sf-customHint{margin:4px 0 0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5}',
    '.wp-sf-notifyStatus{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.wp-sf-notifyStatus>.wp-sf-customHint{margin:0}',
    '.wp-sf-fileInput{display:none}',
    '.wp-sf-uploadStatus{margin:5px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}',
    '.wp-sf-uploadError{color:var(--dsw-alias-label-error)}',
    '.wp-sf-customList{display:flex;flex-direction:column;gap:4px;margin-top:8px}',
    '.wp-sf-customItem{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:7px;color:var(--dsw-alias-label-primary);font-size:12px}',
    '@keyframes wpBubbleFade{0%,88%{opacity:1}100%{opacity:0}}',
    '@keyframes wpPuffIn{0%{opacity:0;transform:scale(.15)}60%{opacity:1;transform:scale(1.14)}100%{opacity:1;transform:scale(1)}}',
    '@keyframes wpCloudIn{0%{opacity:0;transform:scale(.32)}62%{opacity:1;transform:scale(1.06)}100%{opacity:1;transform:scale(1)}}',
    '@keyframes wpTextIn{0%{opacity:0;transform:translateY(4px) scale(.94)}100%{opacity:1;transform:translateY(0) scale(1)}}',
    '@keyframes wpStarIn{0%{opacity:0;transform:scale(0) rotate(-40deg)}70%{opacity:1;transform:scale(1.2) rotate(8deg)}100%{opacity:1;transform:scale(1) rotate(0)}}',
    '@media (prefers-reduced-motion: reduce){.wp-bubble,.wp-bubble::before,.wp-bubbleCloud,.wp-bubbleText,.wp-bubblePuff{animation:none}}',
    '.wp-sf-pickerList{max-height:220px;overflow:auto;display:flex;flex-direction:column;gap:1px}',
    '.wp-sf-pickerEntry{display:flex;flex-direction:column}',
    '.wp-sf-pickerRow{display:flex;align-items:center;gap:2px}',
    '.wp-sf-previewBtn{appearance:none;border:0;background:0 0;cursor:pointer;color:var(--dsw-alias-label-tertiary);line-height:1;padding:6px;border-radius:6px;flex:none;display:inline-flex;align-items:center;justify-content:center}',
    '.wp-sf-previewBtn:hover{color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-module-platform)}',
    '.wp-sf-pickerItem{appearance:none;border:0;background:0 0;font:inherit;text-align:left;cursor:pointer;color:var(--dsw-alias-label-primary);border-radius:6px;padding:5px 8px;font-size:13px;flex:1;min-width:0}',
    '.wp-sf-pickerItem:hover{background:var(--dsw-alias-bg-module-platform)}',
    // 预览视频：展开在对应条目下方（左缩进对齐条目文字）
    '.wp-sf-previewVideo{width:calc(100% - 30px);margin:2px 0 6px 30px;aspect-ratio:16/9;border-radius:6px;background:#000;display:block}',
    '.wp-sf-pickerItem[data-on=true]{color:var(--dsw-alias-brand-primary);font-weight:500}',
    // ===== 触发规则：列表条目 + 编辑器 =====
    '.wp-rule-item{border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:4px}',
    '.wp-rule-item+.wp-rule-item{margin-top:8px}',
    '.wp-rule-head{display:flex;align-items:center;gap:8px;min-width:0}',
    '.wp-rule-name{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.wp-rule-sum{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5}',
    '.wp-rule-meta{display:flex;align-items:center;gap:10px;flex-wrap:wrap;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5}',
    '.wp-rule-btn{appearance:none;font:inherit;cursor:pointer;border:1px solid var(--dsw-alias-border-l2);background:0 0;color:var(--dsw-alias-label-secondary);border-radius:7px;padding:3px 10px;font-size:12px;line-height:1.5;flex:none;display:inline-flex;align-items:center;justify-content:center;gap:5px}',
    '.wp-rule-invalid{color:var(--dsw-alias-state-error-primary,#d33);font-size:12px;line-height:1.5;margin-left:4px}',
    '.wp-rule-btn:hover{color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-dimmed)}',
    '.wp-rule-btnDestructive:hover{color:var(--dsw-alias-label-error);border-color:var(--dsw-alias-label-error)}',
    '.wp-rule-editor{border:1px solid var(--dsw-alias-border-l2);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:10px;margin-top:8px}',
    '.wp-rule-editor .wp-sf-row{grid-template-columns:minmax(0,1.5fr) minmax(180px,1fr) auto;align-items:center}',
    '.wp-rule-natural{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 12px;background:var(--dsw-alias-bg-module-platform);border-radius:8px;color:var(--dsw-alias-label-primary);font-size:13px}',
    '.wp-rule-natural .wp-sf-select{width:auto;min-width:180px}.wp-rule-natural .wp-sf-input{width:180px;height:34px}',
    '.wp-rule-advanced{align-self:flex-start}',
    '.wp-rule-actions{border-top:1px solid var(--dsw-alias-border-l2);display:flex;justify-content:flex-end;gap:8px;padding-top:12px}',

    '.wp-rule-tplLabel{flex:0 0 100%;display:block;margin:0 0 2px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}',
    '.wp-rule-condHead{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:2px}',
    '.wp-rule-condTitle{position:absolute;left:0;top:7px;margin:0;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}',
    '.wp-rule-conditions{position:relative;padding-top:36px}.wp-rule-conditions>.wp-sf-add{position:absolute;right:0;top:0}',
    '.wp-rule-timing{display:grid;grid-template-columns:1fr;align-items:center;gap:10px}.wp-rule-timing .wp-sf-inline{display:grid;grid-template-columns:72px minmax(0,1fr);align-items:center;gap:8px;flex:none}',
    '.wp-rule-cond{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;align-items:center;gap:8px;padding:8px 0}',
    '.wp-rule-cond .wp-sf-select,.wp-rule-cond .wp-sf-input{width:100%;min-width:0;height:34px;box-sizing:border-box}',
    '.wp-rule-tpl{display:flex;flex-wrap:wrap;gap:6px}',

    '.wp-rule-control{display:flex;align-items:center;gap:6px;min-width:0}',
    '.wp-rule-editor .wp-sf-inline .wp-sf-input{height:34px;box-sizing:border-box}',
    '.wp-sf-inline .wp-sf-select{width:96px;height:34px;box-sizing:border-box}',
    '.wp-rule-control{width:100%}.wp-rule-control .wp-sf-input,.wp-rule-control .wp-sf-select{width:100%;height:34px;box-sizing:border-box}',
    '.wp-rule-controlUnit{display:flex;align-items:center;gap:6px;min-width:0}',
    '.wp-rule-controlUnit .wp-sf-input{width:96px;height:34px;box-sizing:border-box}',
    '.wp-rule-unit{color:var(--dsw-alias-label-secondary);font-size:12px;white-space:nowrap}',
    '.wp-rule-prio{accent-color:var(--dsw-alias-brand-primary)}',
    '.wp-rule-error{color:var(--dsw-alias-label-error);font-size:12px;line-height:1.5;margin:0}',
    '@media (max-width:640px){.wp-sf-body{padding:12px}.wp-sf-field{flex-direction:column;gap:6px}.wp-sf-fieldIntent{align-items:stretch}.wp-sf-label{flex:auto;padding-top:0}.wp-sf-row{grid-template-columns:1fr}.wp-sf-inline{white-space:normal}.wp-rule-timing{grid-template-columns:1fr}.wp-sf-picker{position:fixed;left:12px;right:12px;top:auto;bottom:12px;width:auto;max-width:none}.wp-rule-editor .wp-sf-row,.wp-rule-cond{grid-template-columns:1fr}.wp-rule-cond .wp-sf-select,.wp-rule-cond .wp-sf-input{min-width:100%}}',
    // ===== 设置界面 V2：分区卡片、统一字段节奏、整行活跃程度、摘要式规则 =====
    '.wp-sf-card{overflow:hidden}.wp-sf-cardOpen{overflow:visible;background:var(--dsw-alias-bg-layer-2)}.wp-sf-cardBare{overflow:visible}',
    '.wp-sf-body{gap:14px;padding:18px;background:var(--dsw-alias-bg-layer-2)}',
    '.wp-sf-panel{border:1px solid var(--dsw-alias-border-l2);border-radius:12px;background:var(--dsw-alias-bg-layer-3);padding:16px;min-width:0}',
    '.wp-sf-sectionHead{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:14px}',
    '.wp-sf-section{margin:0;padding:0;border:0;font-size:14px;line-height:1.4}',
    '.wp-sf-sectionHint{max-width:58%;margin:1px 0 0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5;text-align:right}',
    '.wp-sf-fieldGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.wp-sf-fieldGridPools{grid-template-columns:1fr}',
    '.wp-sf-field{display:flex;flex-direction:column;align-items:stretch;gap:8px;padding:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2);min-width:0}',
    '.wp-sf-field+.wp-sf-field{border-top:1px solid var(--dsw-alias-border-l2)}.wp-sf-fieldIntent{align-items:stretch}.wp-sf-fieldIntent .wp-sf-label{padding-top:0}',
    '.wp-sf-label{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex:auto;padding:0;font-size:13px}.wp-sf-fieldHint{display:inline;margin:0;font-size:11px;text-align:right}',
    '.wp-sf-control,.wp-sf-pickerWrap{width:100%;min-width:0}.wp-sf-chips{min-height:40px;box-sizing:border-box;padding:6px 8px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-3)}',
    '.wp-sf-add{min-height:28px;border-radius:7px;padding:3px 10px}.wp-sf-chips>.wp-sf-add{border:0;padding-left:6px;padding-right:6px}',
    '.wp-sf-input,.wp-sf-select{box-sizing:border-box;width:100%;height:38px;background:var(--dsw-alias-bg-layer-3)}.wp-sf-input[type=number],.wp-sf-inline .wp-sf-input[type=number]{width:100%;height:38px}',
    '.wp-sf-toggleGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px}',
    '.wp-sf-toggleItem{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;box-sizing:border-box;min-height:88px;padding:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2);cursor:pointer}',
    '.wp-sf-toggleItem>.wp-sf-checkbox{flex:none;margin-top:2px}.wp-sf-toggleText{display:flex;flex-direction:column;gap:4px;min-width:0;color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500}.wp-sf-toggleTitle{white-space:nowrap;line-height:1.5}.wp-sf-toggleHint{color:var(--dsw-alias-label-tertiary);font-size:11px;font-weight:400;line-height:1.45}',
    // 被系统偏好暂时接管（如减少动态效果时禁用的开关）：整卡降透明度
    '.wp-sf-toggleSuspended{opacity:.55}.wp-sf-toggleSuspended>.wp-sf-checkbox{cursor:default}',
    // 配置页加载态：表单结构保留但不可交互，避免把默认值误当成真实配置去点
    '.wp-sf-loadingText{margin:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.6}',
    '.wp-sf-loading .wp-sf-body{pointer-events:none;opacity:.6}',
    // 插件页（bare）没有折叠卡片页头：自动保存状态与错误显示在表单顶部
    '.wp-sf-statusRow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 2px;min-height:19px}',
    '.wp-sf-statusRow>.wp-sf-error{margin:0}',
    '.wp-sf-settingGrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px}',
    '.wp-sf-settingItem{display:grid;grid-template-rows:minmax(46px,auto) 38px;gap:8px;box-sizing:border-box;padding:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-size:13px;min-width:0}',
    '.wp-sf-settingLabel{display:flex;flex-direction:column;align-items:flex-start;gap:3px;min-width:0;font-weight:500}.wp-sf-settingTitle{white-space:nowrap;line-height:1.5}.wp-sf-settingHint{color:var(--dsw-alias-label-tertiary);font-size:11px;font-weight:400;line-height:1.4}',
    '.wp-sf-activityRow{display:grid;grid-template-columns:minmax(160px,.7fr) minmax(280px,1.3fr);align-items:center;gap:18px;padding:12px;border:1px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}',
    '.wp-sf-activityText{display:flex;flex-direction:column;gap:3px;color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500}.wp-sf-segments{display:grid;grid-template-columns:repeat(3,1fr);gap:3px;padding:3px;border-radius:9px;background:var(--dsw-alias-bg-module-platform)}',
    '.wp-sf-segment{appearance:none;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:20px;padding:6px 10px;cursor:pointer}.wp-sf-segment:hover{color:var(--dsw-alias-label-primary)}',
    '.wp-sf-segment[aria-pressed=true]{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:0 1px 4px rgba(0,0,0,.12)}',
    '.wp-sf-segment:focus-visible,.wp-rule-btn:focus-visible,.wp-sf-add:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}.wp-sf-toggleItem:focus-within{border-color:var(--dsw-alias-brand-primary)}',
    '.wp-sf-customField{background:var(--dsw-alias-bg-layer-2)}.wp-sf-customPath{padding:0 8px}.wp-rule-cond>input:nth-last-child(2){grid-column:1/-2}',
    '.wp-rule-list{display:flex;flex-direction:column;gap:10px}.wp-rule-item{padding:0;gap:0;overflow:hidden;background:var(--dsw-alias-bg-layer-2)}.wp-rule-item+.wp-rule-item{margin-top:0}',
    '.wp-rule-head{padding:13px 14px}.wp-rule-titleBlock{display:flex;flex-direction:column;gap:3px;flex:1;min-width:0}.wp-rule-name{flex:none}.wp-rule-sum{padding:0 14px 13px}.wp-rule-meta{padding:10px 14px;border-top:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3)}',
    '.wp-rule-meta .wp-rule-btn{margin-left:auto}.wp-rule-add{align-self:flex-start;margin-top:2px}.wp-rule-editor{position:relative;margin:0;padding:0;gap:0;overflow:visible;background:var(--dsw-alias-bg-layer-2)}',
    '.wp-rule-editorHead{padding:14px;border-bottom:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3)}.wp-rule-editorName{display:flex;flex-direction:column;gap:7px;color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600}',
    '.wp-rule-natural{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);align-items:start;gap:18px;padding:14px;border-radius:0;background:transparent}.wp-rule-natural .wp-sf-select,.wp-rule-natural .wp-sf-input{width:100%;min-width:0;height:38px}',
    '.wp-rule-sentenceGroup{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:start;gap:10px;min-width:0}.wp-rule-sentenceWord{padding-top:9px;white-space:nowrap}.wp-rule-sentenceControls{display:flex;flex-direction:column;gap:8px;min-width:0}.wp-rule-actionPicker{position:relative;z-index:2;min-width:0}.wp-rule-actionPicker .wp-sf-picker{z-index:100}.wp-rule-missing{padding:0 14px 12px!important}.wp-rule-advanced{align-self:flex-start;margin:0 14px 12px}',
    '.wp-rule-advancedPanel{display:flex;flex-direction:column;gap:14px;padding:14px;border-top:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3)}.wp-rule-conditions{padding-top:36px}',
    '.wp-rule-cond .wp-sf-select,.wp-rule-cond .wp-sf-input{height:38px}.wp-rule-cond>.wp-rule-btn:last-child{grid-column:4}.wp-rule-timing{grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.wp-rule-timing .wp-sf-inline{display:flex;flex-direction:column;align-items:stretch;gap:7px;white-space:normal}.wp-rule-timing .wp-sf-inline:last-child{grid-column:1/-1}',
    '.wp-rule-controlUnit,.wp-rule-control{width:100%}.wp-rule-controlUnit .wp-sf-input{width:100%;height:38px}.wp-rule-priority{display:grid;grid-template-columns:auto minmax(0,1fr) 46px;align-items:center;gap:12px}.wp-rule-priorityLabel{white-space:nowrap}.wp-rule-prio{display:block;width:100%;min-width:0;margin:0}.wp-rule-priorityValue{width:46px;height:38px;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary)}',
    '.wp-rule-actions{justify-content:space-between;padding:12px 14px;border-top:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-3)}.wp-rule-actionEnd{display:flex;gap:8px;margin-left:auto}',
    '.wp-rule-btnPrimary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:#fff}.wp-rule-btnPrimary:hover{color:#fff;filter:brightness(1.06)}.wp-rule-btn:disabled,.wp-sf-add:disabled{cursor:not-allowed;opacity:.45}',
    '.wp-rule-templateBody{padding:14px}.wp-rule-templateActions{display:flex;justify-content:flex-end;padding:12px 14px;border-top:1px solid var(--dsw-alias-border-l2)}',
    '@media (min-width:521px){.wp-rule-actionPicker .wp-sf-picker{left:auto;right:0;width:max(100%,340px);max-width:min(420px,calc(100vw - 48px))}}',
    '@media (max-width:760px){.wp-sf-fieldGrid,.wp-sf-toggleGrid,.wp-sf-settingGrid{grid-template-columns:1fr 1fr}.wp-sf-fieldGridPools{grid-template-columns:1fr}.wp-sf-toggleItem:last-child,.wp-sf-settingItem:last-child{grid-column:1/-1}.wp-sf-activityRow{grid-template-columns:1fr}.wp-rule-natural{grid-template-columns:1fr}.wp-rule-timing{grid-template-columns:1fr 1fr}.wp-rule-timing .wp-sf-inline:last-child{grid-column:1/-1}}',
    '@media (max-width:520px){.wp-sf-body{padding:10px;gap:10px}.wp-sf-panel{padding:12px}.wp-sf-sectionHead{display:block}.wp-sf-sectionHint{max-width:none;margin-top:4px;text-align:left}.wp-sf-fieldGrid,.wp-sf-toggleGrid,.wp-sf-settingGrid{grid-template-columns:1fr}.wp-sf-toggleItem:last-child,.wp-sf-settingItem:last-child{grid-column:auto}.wp-sf-fieldHint{display:block;text-align:left}.wp-sf-label{display:block}.wp-sf-customDir{align-items:stretch;flex-wrap:wrap}.wp-sf-customPath{flex-basis:100%;padding:0}.wp-rule-head{align-items:flex-start;flex-wrap:wrap}.wp-rule-titleBlock{flex-basis:calc(100% - 28px)}.wp-rule-sentenceGroup{grid-template-columns:1fr;gap:5px}.wp-rule-sentenceWord{padding-top:0}.wp-rule-timing{grid-template-columns:1fr}.wp-rule-timing .wp-sf-inline:last-child{grid-column:auto}.wp-rule-cond{grid-template-columns:1fr}.wp-rule-cond>.wp-rule-btn:last-child,.wp-rule-cond>input:nth-last-child(2){grid-column:auto}.wp-rule-priority{grid-template-columns:1fr 46px}.wp-rule-priorityLabel{grid-column:1/-1}.wp-rule-actions{flex-wrap:wrap}.wp-rule-actionEnd{width:100%;margin-left:0}.wp-rule-actionEnd .wp-rule-btn{flex:1}.wp-sf-picker{position:fixed;left:12px;right:12px;top:auto;bottom:12px;width:auto;max-width:none}}',
].join('\n');
